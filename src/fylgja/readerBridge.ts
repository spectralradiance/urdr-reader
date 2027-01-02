import { liveQuery, type Subscription } from 'dexie'
import { db, type Bookmark, type Quote as ReaderQuote, type ShelfBook } from '../db/db.ts'
import { FINISHED } from '../features/reader/place.ts'
import { authorName, displayHeading, shortTitle } from '../lib/format.ts'
import type { Library } from './library/library.ts'
import type { Item, Quote } from './model/types.ts'

/**
 * Joins the reader to the library. The reader keeps its shelf, places and highlights in this
 * browser's database, quick to write on every page turn; the library keeps files, which sync.
 * This copies between them:
 *
 * - a book opened or added in the reader gets an item in the library;
 * - a book's bookmark goes to the item, as how far the user has got, and back from another device.
 *   A page only looked at stays in the reader;
 * - quotes saved in the reader and in the library are the same quotes.
 */

/** What had been copied by last time, so something missing is known to be new or deleted. */
interface Known {
  books: string[]
  /** Quote ID to its note then. */
  quotes: Record<string, string>
  /**
   * Book ID to the item its quotes were copied to, kept when that is removed. Missing from what was
   * saved before this was looked after.
   */
  items?: Record<string, string>
  /** Books whose bookmark was on both sides. */
  bookmarks?: string[]
}

const KNOWN_KEY = 'library.bridge'
const DELAY_MS = 1000
/** Reading moves the place every few seconds; the library, and so the repository, needn't. */
const PROGRESS_EVERY_MS = 60_000
const START = { chapterIndex: 0, block: 0, offset: 0 }

const toLibraryQuote = (q: ReaderQuote): Quote => {
  const at = new Date(q.createdAt).toISOString()
  return {
    id: q.id,
    text: q.text,
    location: displayHeading(q.chapterTitle) || undefined,
    note: q.note,
    passage: { bookId: q.bookId, chapterIndex: q.chapterIndex, start: q.start, end: q.end },
    createdAt: at,
    updatedAt: at,
  }
}

const toReaderQuote = (item: Item, authors: string[], q: Quote): ReaderQuote => {
  const p = q.passage!
  const hosted = /^pg(\d+)$/.exec(p.bookId)?.[1]
  return {
    id: q.id,
    bookId: p.bookId,
    bookTitle: item.title,
    authors,
    ebookNo: hosted ? Number(hosted) : undefined,
    chapterIndex: p.chapterIndex,
    chapterTitle: q.location ?? '',
    text: q.text,
    note: q.note,
    start: p.start,
    end: p.end,
    createdAt: Date.parse(q.createdAt),
  }
}

const samePlace = (a: NonNullable<Quote['passage']>, b: NonNullable<Quote['passage']>) =>
  a.bookId === b.bookId &&
  a.chapterIndex === b.chapterIndex &&
  a.start.block === b.start.block &&
  a.start.offset === b.start.offset &&
  a.end.block === b.end.block &&
  a.end.offset === b.end.offset

export class ReaderBridge {
  private readonly library: Library
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> = Promise.resolve()
  private lastProgress = 0
  private subscription: Subscription | undefined

  constructor(library: Library) {
    this.library = library
  }

  start() {
    this.library.subscribe(() => this.schedule())
    this.subscription = liveQuery(() =>
      Promise.all([db.shelf.toArray(), db.bookmarks.toArray(), db.quotes.toArray()]),
    ).subscribe({
      next: () => this.schedule(),
      error: (e: unknown) => console.error('Watching the reader failed', e),
    })
    // Leaving is the time to be up to date, whatever the last minute held.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void this.copy(true)
    })
  }

  stop() {
    this.subscription?.unsubscribe()
    clearTimeout(this.timer)
  }

  private schedule(delay = DELAY_MS) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.copy(), delay)
  }

  /** Brings both sides level. Safe to run at any time, and any number of times. */
  copy(withProgress = false): Promise<void> {
    clearTimeout(this.timer)
    this.running = this.running
      .then(() => this.run(withProgress))
      .catch((e: unknown) => console.error('Copying between the reader and the library failed', e))
    return this.running
  }

  private async run(withProgress: boolean) {
    const row = await db.settings.get(KNOWN_KEY)
    const known = (row?.value as Known | undefined) ?? { books: [], quotes: {} }
    const before = JSON.stringify(known)
    await this.copyBooks(known, await db.shelf.toArray())
    await this.copyQuotes(known)
    await this.copyBookmarks(known, withProgress)
    if (JSON.stringify(known) !== before) await db.settings.put({ key: KNOWN_KEY, value: known })
  }

  private link(book: Pick<ShelfBook, 'bookId' | 'title' | 'authors'>) {
    return this.library.linkReadable({
      bookId: book.bookId,
      title: shortTitle(book.title),
      authors: book.authors.map(authorName),
    })
  }

  private async copyBooks(known: Known, shelf: ShelfBook[]) {
    const have = this.library.readable()
    const seen = new Set(known.books)
    for (const book of shelf) {
      // Seen before and gone from the library: the user removed it, so leave it out.
      if (seen.has(book.bookId)) continue
      if (!have.has(book.bookId)) await this.link(book)
      known.books.push(book.bookId)
    }
  }

  private async copyQuotes(known: Known) {
    const inReader = new Map((await db.quotes.toArray()).map((q) => [q.id, q]))
    const inLibrary = new Map(
      this.library
        .quotes()
        .filter(({ quote }) => quote.passage)
        .map((q) => [q.quote.id, q]),
    )
    const items = (known.items ??= {})
    const before = this.library.readable()
    /** Whether a book's item is the one its quotes were copied to, not one made since that was removed. */
    const sameItem = (bookId: string) => {
      const now = this.library.readable().get(bookId)?.id
      return now !== undefined && now === (items[bookId] ?? before.get(bookId)?.id)
    }
    for (const q of inReader.values()) {
      const theirs = inLibrary.get(q.id)
      if (theirs) {
        // The library is where notes are written.
        if ((theirs.quote.note ?? '') !== (q.note ?? ''))
          await db.quotes.update(q.id, { note: theirs.quote.note })
        // And where a quote can be attached to another line, or another book.
        if (!samePlace(q, theirs.quote.passage!)) {
          const authors = this.library.creditsOf(theirs.item).map((c) => c.person.name)
          await db.quotes.put(toReaderQuote(theirs.item, authors, theirs.quote))
        }
      } else if (
        !(q.id in known.quotes) ||
        (this.library.readable().has(q.bookId) && !sameItem(q.bookId))
      ) {
        const itemId = await this.link({ ...q, title: q.bookTitle })
        await this.library.addQuote(itemId, toLibraryQuote(q))
      } else if (sameItem(q.bookId)) {
        // Copied before and gone from an item that's still there: the user deleted it.
        await db.quotes.delete(q.id)
        delete known.quotes[q.id]
        continue
      }
      known.quotes[q.id] = theirs?.quote.note ?? q.note ?? ''
    }
    for (const [id, { item, quote }] of inLibrary) {
      if (inReader.has(id)) continue
      if (id in known.quotes) {
        await this.library.removeQuote(item.id, id)
        delete known.quotes[id]
      } else {
        const authors = this.library.creditsOf(item).map((c) => c.person.name)
        await db.quotes.put(toReaderQuote(item, authors, quote))
        known.quotes[id] = quote.note ?? ''
      }
    }
    const readable = this.library.readable()
    for (const { bookId } of await db.quotes.toArray()) {
      const item = readable.get(bookId)
      if (item) items[bookId] = item.id
    }
  }

  private async copyBookmarks(known: Known, now: boolean) {
    const items = this.library.readable()
    const local = new Map((await db.bookmarks.toArray()).map((b) => [b.bookId, b]))

    // On both sides before, and gone from one: the user took it out.
    for (const bookId of known.bookmarks ?? []) {
      const item = items.get(bookId)
      if (!item) continue
      if (!local.has(bookId)) {
        if (item.progress) await this.library.forgetReading(item.id)
        items.delete(bookId)
      } else if (!item.progress) {
        await db.bookmarks.delete(bookId)
        local.delete(bookId)
        items.delete(bookId)
      }
    }
    await this.levelBookmarks(items, local, now)
    const level = this.library.readable()
    known.bookmarks = (await db.bookmarks.toCollection().primaryKeys()).filter(
      (id) => level.get(id)?.progress,
    )
  }

  private async levelBookmarks(
    items: Map<string, Item>,
    local: Map<string, Bookmark>,
    now: boolean,
  ) {
    // From another device: carry on from where that one was.
    for (const [bookId, { progress }] of items) {
      if (!progress) continue
      const updatedAt = Date.parse(progress.updatedAt)
      const here = local.get(bookId)
      // Begun again since it was finished here: back to the start, not to the end once more.
      const again = progress.percent === 0 && here !== undefined && here.percent >= FINISHED
      const place = progress.place ?? (again ? START : undefined)
      if (!place || updatedAt <= (here?.updatedAt ?? 0)) continue
      const bookmark = { bookId, ...place, percent: progress.percent / 100, updatedAt }
      await db.bookmarks.put(bookmark)
      if (updatedAt > ((await db.positions.get(bookId))?.updatedAt ?? 0))
        await db.positions.put(bookmark)
    }

    const moved = [...local.values()].filter((p) => {
      const item = items.get(p.bookId)
      return (
        item &&
        item.status !== 'done' &&
        p.updatedAt > Date.parse(item.progress?.updatedAt ?? '1970-01-01')
      )
    })
    if (!moved.length) return
    // What the user will look for at once.
    const urgent = moved.some(
      (p) => p.percent >= FINISHED || p.byHand || !items.get(p.bookId)!.progress,
    )
    const wait = this.lastProgress + PROGRESS_EVERY_MS - Date.now()
    if (!now && !urgent && wait > 0) {
      this.schedule(wait)
      return
    }
    this.lastProgress = Date.now()
    for (const p of moved)
      await this.library.recordReading(items.get(p.bookId)!.id, {
        percent: Math.round(p.percent * 100),
        place: { chapterIndex: p.chapterIndex, block: p.block, offset: p.offset },
        updatedAt: new Date(p.updatedAt).toISOString(),
      })
  }
}
