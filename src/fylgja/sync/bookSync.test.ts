import 'fake-indexeddb/auto'
import { HostError, MemoryRemote } from '@norn-apps/git-sync'
import { Dexie } from 'dexie'
import initSqlJs from 'sql.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookFolder } from '../../books/bookFolder.ts'
import type { Library as LibraryType } from '../library/library.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'

const { db } = await import('../../db/db.ts')
const { deleteLocalBook, importFile, originalFile } = await import('../../books/local.ts')
const { bookFileName, namedBook, withoutId } = await import('../../books/bookFolder.ts')
const { Library } = await import('../library/library.ts')
const { BookSync } = await import('./bookSync.ts')
const SQL = await initSqlJs()

const text = (title: string, length = 40) =>
  new File([`# ${title}\n\n${'word '.repeat(length)}`], `${title}.md`)

class MemoryFolder implements BookFolder {
  files = new Map<string, Blob>()
  list = async () => [...this.files].map(([name, b]) => ({ name, size: b.size }))
  read = async (name: string) => new File([this.files.get(name)!], name)
  write = async (name: string, data: Blob) => void this.files.set(name, data)
  remove = async (name: string) => void this.files.delete(name)
  rename = async (name: string, to: string) => {
    this.files.set(to, this.files.get(name)!)
    this.files.delete(name)
  }
}

let remote: MemoryRemote
/** The library every device has, as the library sync sees to. */
let library: LibraryType

const device = (folder: BookFolder | null = null, connected = true) =>
  new BookSync(
    library,
    {
      subscribe: () => () => true,
      getSnapshot: () => ({ status: { state: 'off' }, repo: null, conflicts: [] }),
      target: () => (connected ? { remote, branch: 'main' } : null),
    },
    folder,
  )

/** Another device has the same library and none of the files. */
async function onANewDevice() {
  db.close()
  await Dexie.delete(db.name)
  await db.open()
}

async function add(file: File) {
  const { id, title } = await importFile(file)
  await library.linkReadable({ bookId: id, title, authors: [] })
  return id
}

beforeEach(async () => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
    removeItem: (k: string) => kept.delete(k),
  })
  remote = new MemoryRemote()
  await remote.push({ 'items/x.json': '{}' })
  library = await Library.open(new MemoryFileStore(), SQL)
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await onANewDevice()
})

describe('names', () => {
  it('say which book a file is, and stay readable and safe', () => {
    const id = 'epub-0123456789abcdef'
    const name = bookFileName(id, 'What? A/B: C', 'Ann Ê')
    expect(name).toBe('What A B C - Ann Ê (epub-0123456789abcdef).epub')
    expect(namedBook(name)).toEqual({ id, part: 1, of: 1 })
    expect(namedBook(`${name}.part2of3`)).toEqual({ id, part: 2, of: 3 })
    expect(namedBook('Ann.epub')).toBeNull()
    expect(withoutId(`${name}.part2of3`)).toBe('What A B C - Ann Ê.epub')
    expect(bookFileName(id, 'x'.repeat(300)).length).toBeLessThan(120)
  })
})

describe('syncing ebooks', () => {
  it('carries them to another device, a long one in parts, unchanged', async () => {
    const small = await add(text('Small'))
    const long = await add(text('Long', 900))
    const before = await (await originalFile(long))!.text()
    await device().run()
    const paths = [...remote.commits.get(remote.branches.get('main')!)!.keys()]
    expect(paths).toContain('items/x.json')
    expect(paths.filter((p) => p.includes(long))).toHaveLength(5)

    await onANewDevice()
    const b = device()
    await b.run()
    expect(b.getSnapshot()).toMatchObject({ state: 'idle', failed: new Map() })
    expect((await db.localBooks.toCollection().primaryKeys()).toSorted()).toEqual(
      [small, long].toSorted(),
    )
    expect(await (await originalFile(long))!.text()).toBe(before)
    // Nothing new, nothing sent.
    const head = remote.branches.get('main')
    await b.run()
    expect(remote.branches.get('main')).toBe(head)
  })

  it('leaves a book deleted here on the others, until asked for', async () => {
    const id = await add(text('Gone'))
    await device().run()
    await deleteLocalBook(id)
    const a = device()
    await a.run()
    expect(await db.localBooks.count()).toBe(0)
    expect(a.getSnapshot().stored.has(id)).toBe(true)
    a.get(id)
    await a.run()
    expect(await db.localBooks.get(id)).toBeDefined()
  })

  it('fetches only what is asked for when told to', async () => {
    const one = await add(text('One'))
    await add(text('Two'))
    await device().run()
    await onANewDevice()
    const b = device()
    b.setKeep('chosen')
    await b.run()
    expect(await db.localBooks.count()).toBe(0)
    b.get(one)
    await b.run()
    expect(await db.localBooks.toCollection().primaryKeys()).toEqual([one])
  })

  it('fetches the ones being read, when that’s what is kept', async () => {
    const reading = await add(text('Begun'))
    await add(text('Waiting'))
    await device().run()
    await onANewDevice()
    await library.update(library.readable().get(reading)!.id, { status: 'in-progress' })
    const b = device()
    b.setKeep('reading')
    await b.run()
    expect(await db.localBooks.toCollection().primaryKeys()).toEqual([reading])
  })

  it('clears only books the other side has, keeps the place, and brings them back', async () => {
    const sent = await add(text('Sent'))
    const a = device()
    await a.run()
    const unsent = await add(text('Unsent'))
    const place = { bookId: sent, chapterIndex: 0, block: 3, offset: 0, percent: 0.4, updatedAt: 5 }
    await db.positions.put(place)
    expect(await a.clear([sent, unsent])).toBe(1)
    expect(await db.localBooks.toCollection().primaryKeys()).toEqual([unsent])
    expect(await originalFile(sent)).toBeUndefined()
    expect(await db.positions.get(sent)).toEqual(place)
    // It isn't fetched again by itself, though every book is kept here.
    await a.run()
    expect(await db.localBooks.get(sent)).toBeUndefined()
    await a.bringBack()
    expect(await db.localBooks.get(sent)).toBeDefined()
  })

  it('never clears the computer’s own folder, or the only copies there are', async () => {
    const id = await add(text('Home'))
    await device().run()
    await expect(device(new MemoryFolder()).clear([id])).rejects.toThrow()
    await expect(device(null, false).clear([id])).rejects.toThrow()
    expect(await db.localBooks.get(id)).toBeDefined()
  })

  it('goes on when someone pushes first, and waits when asked to', async () => {
    const id = await add(text('Raced'))
    remote.beforeCommit = async () => void (await remote.push({ 'items/y.json': '{}' }))
    const store = remote.binary.store.bind(remote.binary)
    let refused = false
    remote.binary.store = async (data) => {
      if (refused) return store(data)
      refused = true
      throw new HostError('Slow down', 403, 0.01)
    }
    const a = device()
    await a.run()
    expect(a.getSnapshot().state).toBe('idle')
    const files = remote.commits.get(remote.branches.get('main')!)!
    expect(files.has('items/y.json')).toBe(true)
    expect([...files.keys()].some((p) => p.includes(id))).toBe(true)
  })
})

describe('the ebooks folder', () => {
  it('gets a copy of every ebook, and takes in what is put there', async () => {
    const folder = new MemoryFolder()
    const id = await add(text('Mine'))
    folder.files.set('Dropped.md', text('Dropped'))
    folder.files.set('Broken.epub', new Blob(['not a book']))
    const a = device(folder, false)
    await a.run()
    const names = [...folder.files.keys()]
    expect(names).toContain(`Mine (${id}).md`)
    expect(names).toContain('Broken.epub')
    expect(names).not.toContain('Dropped.md')
    expect(names.find((n) => n.startsWith('Dropped'))).toMatch(/^Dropped \(md-[0-9a-f]{16}\)\.md$/)
    expect(await db.localBooks.count()).toBe(2)

    await deleteLocalBook(id)
    await a.run()
    expect([...folder.files.keys()].some((n) => n.includes(id))).toBe(false)
    expect(await db.localBooks.count()).toBe(1)
  })
})
