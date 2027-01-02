import { HostError, ConflictError, type BinaryFiles, type Remote } from '@norn-apps/git-sync'
import { liveQuery } from 'dexie'
import { bookFileName, namedBook, withoutId, type BookFolder } from '../../books/bookFolder.ts'
import {
  clearLocalBooks,
  forgetRemoved,
  importFile,
  isFileSource,
  isLocalBook,
  originalFile,
  persistStorage,
  removedBooks,
} from '../../books/local.ts'
import { db } from '../../db/db.ts'
import type { Library } from '../library/library.ts'
import type { SyncController } from './syncController.ts'
import { logSync } from './syncLog.ts'

/**
 * Carries the user's ebook files between devices, in `books/` in the library's own repository. The
 * library sync (syncController.ts) holds and merges every record on every device; a book's file never
 * changes, so it's only ever sent once and fetched where it's missing.
 *
 * On the desktop it also keeps a copy of every ebook in one folder, and takes in what is put there.
 *
 * A book deleted from one device stays in the repository and on the others.
 */

/** Every ebook, the ones being read, or only those the user gets one by one. */
export type Keep = 'all' | 'reading' | 'chosen'

export interface BookSyncSnapshot {
  state: 'idle' | 'checking' | 'filing' | 'sending' | 'getting' | 'waiting' | 'error'
  /** Books dealt with in this run, and all it has to do. */
  done: number
  total: number
  title?: string
  message?: string
  /** Books whose file is in the repository. */
  stored: ReadonlySet<string>
  /** Books asked for by hand and not here yet. */
  asked: ReadonlySet<string>
  /** Which books are fetched without asking. */
  keep: Keep
  /** Why each book that couldn't be fetched or sent wasn't. */
  failed: ReadonlyMap<string, string>
}

/** '1' for only the chosen ones; nothing for all of them. */
const KEEP_KEY = 'urdr.books.ondemand'
const DIR = 'books/'
const STORED_KEY = 'urdr.books.stored'
const DELAY_MS = 2000
/** Commits are made in batches: fewer requests, and what was sent counts if the rest fails. */
const BATCH_FILES = 25
const BATCH_BYTES = 150 * 1024 * 1024

interface Stored {
  parts: { blob: string; part: number }[]
  of: number
  size: number
  name: string
}

function recall(): string[] {
  try {
    return JSON.parse(localStorage.getItem(STORED_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

function savedKeep(): Keep {
  try {
    const saved = localStorage.getItem(KEEP_KEY)
    return saved === '1' ? 'chosen' : saved === 'reading' ? 'reading' : 'all'
  } catch {
    return 'all'
  }
}

type Target = { remote: Remote; binary: BinaryFiles; branch: string }

const size = (bytes: number) =>
  bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`

const sleep = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000))

/** What is being done with the ebooks, in a few words; null when nothing is. */
export function bookProgress({ state, done, total }: BookSyncSnapshot): string | null {
  const count = `${(done + 1).toLocaleString()} of ${total.toLocaleString()}`
  switch (state) {
    case 'checking':
      return 'Checking for ebooks…'
    case 'filing':
      return `Copying ebooks into your folder: ${count}`
    case 'sending':
      return `Uploading ebooks: ${count}`
    case 'getting':
      return `Downloading ebooks: ${count}`
    case 'waiting':
      return 'Waiting a few minutes, as GitHub asked'
    default:
      return null
  }
}

export class BookSync {
  private readonly library: Library
  private readonly sync: Pick<SyncController, 'subscribe' | 'getSnapshot' | 'target'>
  private readonly folder: BookFolder | null
  private readonly listeners = new Set<() => void>()
  private snapshot: BookSyncSnapshot = {
    state: 'idle',
    done: 0,
    total: 0,
    // As it was last time, until it has been looked at.
    stored: new Set(recall()),
    asked: new Set(),
    keep: savedKeep(),
    failed: new Map(),
  }
  private books = new Map<string, Stored>()
  private listed: string | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | null = null
  private again = false
  /** Files in the folder that aren't books Urdr can open, so they aren't tried again and again. */
  private readonly passed = new Set<string>()

  constructor(
    library: Library,
    sync: Pick<SyncController, 'subscribe' | 'getSnapshot' | 'target'>,
    folder: BookFolder | null,
  ) {
    this.library = library
    this.sync = sync
    this.folder = folder
  }

  start() {
    let last: string | undefined
    this.sync.subscribe(() => {
      const { status } = this.sync.getSnapshot()
      if (status.state !== 'idle' || status.lastSynced === last) return
      last = status.lastSynced
      void this.run()
    })
    liveQuery(() => db.localBooks.toCollection().primaryKeys()).subscribe({
      next: () => this.schedule(),
      error: (e: unknown) => console.error('Watching the books failed', e),
    })
    // Something may have been put in the folder meanwhile.
    if (this.folder) window.addEventListener('focus', () => this.schedule())
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.snapshot

  private setStored() {
    const ids = [...this.books.keys()]
    this.set({ stored: new Set(ids) })
    try {
      localStorage.setItem(STORED_KEY, JSON.stringify(ids))
    } catch {
      // Storage blocked: it's looked up again next time.
    }
  }

  private set(patch: Partial<BookSyncSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    for (const l of this.listeners) l()
  }

  /** Fetches one book's file now, ahead of any others. */
  get(id: string) {
    const failed = new Map(this.snapshot.failed)
    failed.delete(id)
    this.set({ asked: new Set(this.snapshot.asked).add(id), failed })
    void this.run()
  }

  /** Chooses what's kept here from now on. What's here already stays until it's cleared. */
  setKeep(keep: Keep) {
    try {
      if (keep === 'all') localStorage.removeItem(KEEP_KEY)
      else localStorage.setItem(KEEP_KEY, keep === 'chosen' ? '1' : keep)
    } catch {
      // Storage blocked: it holds until the page closes.
    }
    this.set({ keep })
    if (keep !== 'chosen') void this.run()
  }

  /** Fetches again what was taken off this device, if it's of a kind that's kept here. */
  async bringBack() {
    if (!this.folder) await forgetRemoved()
    await this.run()
  }

  /**
   * Takes books' files off this device, once it's certain that the other side has them. Returns how
   * many were. Never where there's a folder: its files are the ones the other devices get.
   */
  async clear(ids: readonly string[]): Promise<number> {
    const target = this.target()
    if (this.folder || !target) throw new Error('The ebooks here are the only copies.')
    await this.look(target)
    const there = ids.filter((id) => this.books.has(id))
    await clearLocalBooks(there)
    if (there.length)
      logSync(`Took ${there.length === 1 ? 'an ebook' : `${there.length} ebooks`} off this device`)
    return there.length
  }

  retry() {
    this.set({ failed: new Map() })
    this.passed.clear()
    void this.run()
  }

  private schedule() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.run(), DELAY_MS)
  }

  /** Brings the folder, this device and the repository level. One run at a time. */
  run(): Promise<void> {
    clearTimeout(this.timer)
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.alone(() => this.level()).finally(() => {
      this.running = null
      if (this.again) {
        this.again = false
        void this.run()
      }
    })
    return this.running
  }

  /** Two tabs would do everything twice, so the second leaves it to the first. */
  private async alone(work: () => Promise<void>) {
    if (!navigator.locks) return work()
    await navigator.locks.request('urdr-books', { ifAvailable: true }, async (lock) => {
      if (lock) await work()
    })
  }

  private async level() {
    if (this.folder || this.target())
      this.set({ state: 'checking', done: 0, total: 0, title: undefined })
    try {
      if (this.folder) await this.file(this.folder)
      const target = this.target()
      if (target) {
        await this.look(target)
        await this.fetchMissing(target)
        await this.sendNew(target)
      } else if (this.snapshot.stored.size) {
        this.books = new Map()
        this.listed = null
        this.setStored()
      }
      this.set({ state: 'idle', title: undefined, message: undefined })
    } catch (e) {
      // Off the network: the next sync, or the network's return, starts it again.
      if (e instanceof TypeError && /fetch|network|load failed/i.test(e.message)) {
        logSync('Lost the connection while moving ebooks; it will try again', true)
        this.set({ state: 'idle', title: undefined })
        return
      }
      console.error('Syncing the books failed', e)
      const message = e instanceof Error ? e.message : String(e)
      logSync(`Ebooks stopped: ${message}`, true)
      this.set({ state: 'error', message })
    }
  }

  private target(): Target | null {
    const target = this.sync.target()
    return target?.remote.binary
      ? { remote: target.remote, branch: target.branch, binary: target.remote.binary }
      : null
  }

  /** The user disconnected, or connected somewhere else, while this ran. */
  private left = ({ remote }: Target) => this.sync.target()?.remote !== remote

  /** Does it again after the wait, when the host asks for one. */
  private async patiently<T>(ask: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++)
      try {
        return await ask()
      } catch (e) {
        if (!(e instanceof HostError) || e.retryAfter === undefined || attempt === 5) throw e
        const { state } = this.snapshot
        this.set({ state: 'waiting' })
        const minutes = Math.ceil(e.retryAfter / 60)
        logSync(`GitHub asked Urdr to slow down; carrying on in ${minutes} min`)
        await sleep(Math.min(e.retryAfter, 3600))
        this.set({ state })
      }
  }

  private fail(id: string, e: unknown) {
    console.warn(`The file of ${id} was passed over`, e)
    const failed = new Map(this.snapshot.failed)
    failed.set(id, e instanceof Error ? e.message : String(e))
    this.set({ failed })
    const title = this.library.readable().get(id)?.title ?? id
    logSync(`Couldn’t get ${title}: ${failed.get(id)}`, true)
  }

  private nameOf(id: string, fallback: { title: string; authors: string[] }): string {
    const item = this.library.readable().get(id)
    const author = item && this.library.creditsOf(item)[0]?.person.name
    return bookFileName(id, item?.title ?? fallback.title, author ?? fallback.authors[0])
  }

  // ---- The folder ----

  private async file(folder: BookFolder) {
    const [files, here, removed] = await Promise.all([
      folder.list(),
      db.localBooks.toCollection().primaryKeys(),
      removedBooks(),
    ])
    const local = new Set(here)
    const filed = new Set<string>()
    const strangers: string[] = []
    for (const { name, size } of files) {
      const id = namedBook(name)?.id
      if (id && local.has(id)) filed.add(id)
      else if (id && removed.has(id)) await folder.remove(name)
      else if (!this.passed.has(`${name} ${size}`)) strangers.push(name)
    }
    const missing = here.filter((id) => !filed.has(id))
    const total = strangers.length + missing.length
    if (!total) return

    let done = 0
    for (const name of strangers) {
      this.set({ state: 'filing', done: done++, total, title: withoutId(name) })
      try {
        const file = await folder.read(name)
        const { id } = await importFile(new File([file], withoutId(name)))
        // Another copy of a book that's already there stays as the user named it.
        if (filed.has(id) || missing.includes(id)) this.passed.add(`${name} ${file.size}`)
        else {
          const book = (await db.localBooks.get(id))!
          const to = this.nameOf(id, book.manifest)
          if (to !== name) await folder.rename(name, to)
          logSync(`Added ${book.manifest.title} from the ebooks folder`)
          filed.add(id)
        }
      } catch (e) {
        console.warn(`${name} in the books folder can’t be opened`, e)
        logSync(`Couldn’t open ${name}: ${e instanceof Error ? e.message : String(e)}`, true)
        this.passed.add(`${name} ${files.find((f) => f.name === name)!.size}`)
      }
    }
    for (const id of missing) {
      const [book, data] = await Promise.all([db.localBooks.get(id), originalFile(id)])
      if (!book || !data) continue
      this.set({ state: 'filing', done: done++, total, title: book.manifest.title })
      await folder.write(this.nameOf(id, book.manifest), data)
      logSync(`Copied ${book.manifest.title} into the ebooks folder`)
    }
  }

  // ---- The repository ----

  /** What is in the repository now. */
  private async look(target: Target) {
    const head = await this.patiently(() => target.remote.head(target.branch))
    if (head === null) {
      this.books = new Map()
      this.listed = null
    } else if (head !== this.listed) {
      const found = new Map<string, Stored>()
      for (const { path, blob, size } of await this.patiently(() => target.binary.list(head))) {
        const named = path.startsWith(DIR) ? namedBook(path) : null
        if (!named) continue
        const book = found.get(named.id) ?? {
          parts: [],
          of: named.of,
          size: 0,
          name: withoutId(path.slice(DIR.length)),
        }
        // The same book under two names, sent by two devices at once: one copy is enough.
        if (book.of !== named.of || book.parts.some((p) => p.part === named.part)) continue
        book.parts.push({ blob, part: named.part })
        book.size += size
        found.set(named.id, book)
      }
      this.books = new Map([...found].filter(([, b]) => b.parts.length === b.of))
      this.listed = head
    }
    this.setStored()
  }

  private async fetchMissing(target: Target) {
    const tried = new Set<string>()
    for (let done = 0; !this.left(target); done++) {
      const [here, removed] = await Promise.all([
        db.localBooks.toCollection().primaryKeys(),
        removedBooks(),
      ])
      const local = new Set(here)
      const { asked, keep, failed } = this.snapshot
      const readable = this.library.readable()
      const kept = (id: string) =>
        keep !== 'chosen' &&
        !removed.has(id) &&
        readable.has(id) &&
        (keep === 'all' || readable.get(id)!.status === 'in-progress')
      const stillAsked = new Set([...asked].filter((id) => !local.has(id) && this.books.has(id)))
      if (stillAsked.size !== asked.size) this.set({ asked: stillAsked })
      const wanted = [...this.books.keys()].filter(
        (id) =>
          !local.has(id) && !tried.has(id) && !failed.has(id) && (stillAsked.has(id) || kept(id)),
      )
      if (!wanted.length) return
      // Those asked for, then the smallest, so most books are here soonest.
      const id = wanted.toSorted(
        (a, b) =>
          Number(stillAsked.has(b)) - Number(stillAsked.has(a)) ||
          this.books.get(a)!.size - this.books.get(b)!.size,
      )[0]
      if (done === 0) void persistStorage()
      tried.add(id)
      const book = this.books.get(id)!
      const title = this.library.readable().get(id)?.title ?? book.name
      this.set({ state: 'getting', done, total: done + wanted.length, title })
      try {
        const parts: ArrayBuffer[] = []
        for (const { blob } of book.parts.toSorted((a, b) => a.part - b.part))
          parts.push(await this.patiently(() => target.binary.read(blob)))
        const result = await importFile(new File(parts, book.name))
        if (result.id !== id) throw new Error('The file isn’t the one this book had')
        logSync(`Downloaded ${title} (${size(book.size)})`)
      } catch (e) {
        if (e instanceof DOMException && e.name === 'QuotaExceededError')
          throw new Error('This device is out of room for more books.', { cause: e })
        if (e instanceof HostError || e instanceof TypeError) throw e
        this.fail(id, e)
      }
    }
  }

  private async sendNew(target: Target) {
    const readable = this.library.readable()
    const waiting = (await db.localBooks.toArray())
      .filter((b) => isLocalBook(b.id) && !this.books.has(b.id) && readable.has(b.id))
      .map((b) => ({
        ...b,
        size: isFileSource(b.manifest.source) ? b.manifest.source.size : 0,
      }))
      .toSorted((a, b) => a.size - b.size)
    if (!waiting.length || this.listed === null) return

    let batch: { path: string; blob: string }[] = []
    let bytes = 0
    let sent: [string, Stored][] = []
    const commit = async () => {
      if (!batch.length || this.left(target)) return
      const n = sent.length
      await this.add(target, batch, `Add ${n === 1 ? 'a book' : `${n} books`} from Urdr`)
      for (const [id, stored] of sent) this.books.set(id, stored)
      this.setStored()
      logSync(
        `${n === 1 ? 'That ebook is' : `Those ${n} ebooks are`} now there for your other devices`,
      )
      batch = []
      sent = []
      bytes = 0
    }
    try {
      for (const [done, book] of waiting.entries()) {
        if (this.left(target)) return
        const data = await originalFile(book.id)
        if (!data) continue
        this.set({ state: 'sending', done, total: waiting.length, title: book.manifest.title })
        const name = this.nameOf(book.id, book.manifest)
        const { maxBytes } = target.binary
        const of = Math.max(1, Math.ceil(data.size / maxBytes))
        const parts: Stored['parts'] = []
        for (let part = 1; part <= of; part++) {
          const piece = await data.slice((part - 1) * maxBytes, part * maxBytes).arrayBuffer()
          const blob = await this.patiently(() => target.binary.store(piece))
          parts.push({ blob, part })
        }
        for (const { blob, part } of parts)
          batch.push({ path: DIR + name + (of > 1 ? `.part${part}of${of}` : ''), blob })
        logSync(`Uploaded ${book.manifest.title} (${size(data.size)})`)
        sent.push([book.id, { parts, of, size: data.size, name: withoutId(name) }])
        bytes += data.size
        if (sent.length >= BATCH_FILES || bytes >= BATCH_BYTES) await commit()
      }
    } catch (e) {
      // Keep what did arrive.
      await commit().catch(() => {})
      throw e
    }
    await commit()
  }

  /** Puts stored files in a commit, on top of whatever the branch has by then. */
  private async add(target: Target, files: { path: string; blob: string }[], message: string) {
    for (let attempt = 1; ; attempt++) {
      const parent = await this.patiently(() => target.remote.head(target.branch))
      if (parent === null) throw new Error('The branch is gone from the repository.')
      try {
        const { branch, binary } = target
        this.listed = await this.patiently(() => binary.add({ branch, parent, message, files }))
        return
      } catch (e) {
        if (!(e instanceof ConflictError) || attempt === 5) throw e
      }
    }
  }
}
