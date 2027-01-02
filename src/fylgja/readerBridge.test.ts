import 'fake-indexeddb/auto'
import initSqlJs from 'sql.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, type Quote } from '../db/db.ts'
import { Library } from './library/library.ts'
import { yearStats } from './library/stats.ts'
import { ReaderBridge } from './readerBridge.ts'
import { MemoryFileStore } from './storage/fileStore.ts'
import { mergeLibraryFile } from './sync/mergeRecords.ts'

const SHELF = {
  bookId: 'pg1727',
  title: 'The Odyssey / Rendered into English prose',
  authors: ['Homer'],
  addedAt: 1,
}
const quote: Quote = {
  id: 'q1',
  bookId: 'pg1727',
  bookTitle: SHELF.title,
  authors: ['Homer'],
  chapterIndex: 2,
  chapterTitle: 'BOOK II.',
  text: 'Rosy-fingered Dawn',
  start: { block: 1, offset: 0 },
  end: { block: 1, offset: 18 },
  createdAt: Date.UTC(2026, 11, 1),
}
const place = (percent: number, day: number) => ({
  bookId: 'pg1727',
  chapterIndex: 1,
  block: 4,
  offset: 0,
  percent,
  updatedAt: new Date(2026, 11, day, 12).getTime(),
})

async function open() {
  const library = await Library.open(new MemoryFileStore(), await initSqlJs())
  return { library, bridge: new ReaderBridge(library) }
}
const only = (library: Library) => library.allItems()[0]!

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('the reader and the library', () => {
  it('moves a highlight when its quote is attached to another line, and drops it with the line', async () => {
    const { library, bridge } = await open()
    await db.shelf.put(SHELF)
    await db.quotes.put(quote)
    await bridge.copy()
    const owner = { kind: 'item' as const, id: only(library).id }
    const passage = { ...only(library).quotes![0]!.passage!, chapterIndex: 5 }
    await library.attachQuote(owner, 'q1', owner, passage)
    await bridge.copy()
    expect(await db.quotes.get('q1')).toMatchObject({ chapterIndex: 5 })

    const person = { kind: 'person' as const, id: only(library).credits[0]!.personId }
    await library.attachQuote(owner, 'q1', person)
    await bridge.copy()
    await bridge.copy()
    expect(await db.quotes.count()).toBe(0)
    expect(library.savedQuotes()).toMatchObject([{ owner: person, quote: { id: 'q1' } }])

    // And back again.
    await library.attachQuote(person, 'q1', owner, passage)
    await bridge.copy()
    await bridge.copy()
    expect(await db.quotes.count()).toBe(1)
    expect(library.savedQuotes()).toHaveLength(1)
  })

  it('makes an item for a book in the reader, once', async () => {
    const { library, bridge } = await open()
    await db.shelf.put(SHELF)
    await bridge.copy()
    await bridge.copy()
    expect(library.items()).toHaveLength(1)
    expect(only(library)).toMatchObject({ title: 'The Odyssey', externalIds: { urdr: 'pg1727' } })
    // Removed by the user: it stays removed.
    await library.remove(only(library).id)
    await bridge.copy()
    expect(library.items()).toHaveLength(0)
  })

  it('links a book already there, but not another translation', async () => {
    const { library, bridge } = await open()
    const people = ['Homer', 'Robert Fagles']
    const fagles = await library.addManual({ type: 'book', title: 'The Odyssey', people })
    const plain = await library.addManual({ type: 'book', title: 'The Odyssey', people: ['homer'] })
    await db.shelf.put(SHELF)
    await bridge.copy()
    expect(library.items()).toHaveLength(2)
    expect(library.getItem(plain)?.externalIds.urdr).toBe('pg1727')
    expect(library.getItem(fagles)?.externalIds.urdr).toBeUndefined()
  })

  describe('one of the user’s own files', () => {
    const book = (library: Library, title: string, ...people: string[]) =>
      library.addManual({ type: 'book', title, people })
    const file = (library: Library, title: string, ...authors: string[]) =>
      library.linkReadable({ bookId: `epub-${title}-${authors.join()}`, title, authors })

    it('goes to the book it is, though its label leaves things out', async () => {
      const { library } = await open()
      const omens = await book(library, 'Good Omens', 'Terry Pratchett', 'Neil Gaiman')
      const walden = await book(library, 'Walden', 'Henry Thoreau')
      const home = await book(library, 'Always Coming Home', 'Ursula K. Le Guin')
      const cosmos = await book(library, 'Cosmos: A Personal Voyage', 'Carl Edward Sagan')
      const hobbit = await book(library, 'The Hobbit', 'J.R.R. Tolkien')
      expect(await file(library, 'Good Omens', 'Terry Pratchett')).toBe(omens)
      expect(await file(library, 'Hobbit', 'J.R.R. Tolkien')).toBe(hobbit)
      expect(await file(library, 'Walden: Life in the Woods', 'Henry Thoreau')).toBe(walden)
      expect(await file(library, 'Cosmos', 'Carl Sagan')).toBe(cosmos)
      const label = 'ALWAYS COMING HOME: A NOVEL'
      expect(await file(library, label, 'URSULA K.LE GUIN')).toBe(home)
      // That book has its file now, so another edition is kept apart.
      const other = await file(library, 'Always coming home : a novel', 'Ursula K Le Guin')
      expect(other).not.toBe(home)
      expect(library.items()).toHaveLength(6)
    })

    it('is a book of its own when that is a guess', async () => {
      const { library } = await open()
      const before = [
        await book(library, 'Collected Poems', 'Ann Lee'),
        await book(library, 'Collected Poems: Early Work', 'Ann Lee'),
        await book(library, 'Letters', 'Ann Lee'),
        await book(library, 'Essays: First Series', 'Ann Lee'),
        await book(library, 'Rooted', 'Ann Lee'),
      ]
      const files = [
        await file(library, 'Collected Poems: Late Work', 'Ann Lee'),
        await file(library, 'Letters: Volume 2', 'Ann Lee'),
        await file(library, 'Essays: Second Series', 'Ann Lee'),
        await file(library, 'Rooted', 'Bo Lee'),
        await file(library, 'Rooted'),
      ]
      expect(new Set([...before, ...files]).size).toBe(10)
    })

    it('is not taken for a translation it does not name', async () => {
      const { library } = await open()
      const { id } = await library.save({
        sourceId: 'x',
        type: 'book',
        title: 'The Odyssey',
        byline: 'Homer',
        externalIds: { openLibrary: 'x' },
        credits: [
          { name: 'Homer', role: 'author', externalIds: {} },
          { name: 'Emily Wilson', role: 'translator', externalIds: {} },
        ],
        subjects: [],
      })
      expect(await file(library, 'The Odyssey', 'Homer')).not.toBe(id)
    })
  })

  it('follows reading from the start to the end', async () => {
    const { library, bridge } = await open()
    await db.shelf.put(SHELF)
    await db.bookmarks.put(place(0.02, 3))
    await bridge.copy(true)
    expect(only(library)).toMatchObject({
      status: 'in-progress',
      reads: [{ started: '2026-12-03' }],
      progress: { percent: 2 },
    })
    await db.bookmarks.put(place(1, 9))
    await bridge.copy()
    expect(only(library)).toMatchObject({
      status: 'done',
      reads: [{ started: '2026-12-03', finished: '2026-12-09' }],
    })
    expect(yearStats(library.allItems(), 2026).months[11]).toBe(1)
    // Looking something up afterwards doesn't undo that.
    await db.bookmarks.put(place(0.4, 10))
    await bridge.copy(true)
    expect(only(library).status).toBe('done')
  })

  it('carries on from another device’s place', async () => {
    const { library, bridge } = await open()
    const id = await library.linkReadable({ bookId: 'pg1727', title: 'The Odyssey', authors: [] })
    const updatedAt = new Date().toISOString()
    const spot = { chapterIndex: 7, block: 2, offset: 5 }
    await library.recordReading(id, { percent: 50, place: spot, updatedAt })
    await bridge.copy()
    expect(await db.bookmarks.get('pg1727')).toMatchObject({ ...spot, percent: 0.5 })
  })

  it('takes only a bookmark for reading, not a page looked at', async () => {
    const { library, bridge } = await open()
    await db.shelf.put(SHELF)
    await db.positions.put(place(0.4, 3))
    await bridge.copy(true)
    expect(only(library).status).toBe('none')
    expect(only(library).progress).toBeUndefined()
  })

  it('takes a bookmark out on both sides, from either', async () => {
    const { library, bridge } = await open()
    await db.shelf.put(SHELF)
    await db.bookmarks.put(place(0.02, 3))
    await bridge.copy(true)
    await db.bookmarks.delete('pg1727')
    await bridge.copy()
    await bridge.copy()
    expect(only(library)).toMatchObject({ status: 'none', progress: undefined, reads: undefined })
    expect(await db.bookmarks.count()).toBe(0)

    // Put back, then taken out on another device.
    await db.bookmarks.put(place(0.5, 4))
    await bridge.copy(true)
    expect(only(library)).toMatchObject({ status: 'in-progress', progress: { percent: 50 } })
    await library.forgetReading(only(library).id)
    await bridge.copy(true)
    expect(await db.bookmarks.count()).toBe(0)
    expect(only(library).status).toBe('none')
  })

  it('passes on a bookmark set by hand at once', async () => {
    const { library, bridge } = await open()
    await db.shelf.put(SHELF)
    await db.bookmarks.put(place(0.1, 3))
    await bridge.copy()
    await db.bookmarks.put({ ...place(0.2, 4), byHand: true })
    await bridge.copy()
    expect(only(library).progress?.percent).toBe(20)
  })

  it('keeps quotes the same on both sides', async () => {
    const { library, bridge } = await open()
    await db.quotes.put(quote)
    await bridge.copy()
    const item = only(library)
    expect(item.quotes).toMatchObject([{ id: 'q1', location: 'Book II', text: quote.text }])

    // A note written in the library reaches the reader, and the passage survives the edit.
    await library.saveQuote(item.id, { id: 'q1', text: quote.text, note: 'Again!' })
    await bridge.copy()
    expect((await db.quotes.get('q1'))?.note).toBe('Again!')
    expect(only(library).quotes?.[0]?.passage?.chapterIndex).toBe(2)

    // One from another device appears in the reader.
    await library.addQuote(item.id, { ...item.quotes![0]!, id: 'q2' })
    await bridge.copy()
    expect(await db.quotes.get('q2')).toMatchObject({ bookId: 'pg1727', chapterIndex: 2 })

    // Deleting on either side deletes on both.
    await library.removeQuote(item.id, 'q1')
    await db.quotes.delete('q2')
    await bridge.copy()
    expect(await db.quotes.count()).toBe(0)
    expect(only(library).quotes).toBeUndefined()
  })
})

describe('a book taken out of the library', () => {
  const ids = async () => (await db.quotes.toArray()).map((q) => q.id).toSorted()

  it('keeps its highlights, also when another one brings it back', async () => {
    const { library, bridge } = await open()
    await db.shelf.put(SHELF)
    await db.quotes.bulkPut([quote, { ...quote, id: 'q2', note: 'Mine' }])
    await bridge.copy()
    await library.remove(only(library).id)
    await bridge.copy()
    expect(library.items()).toHaveLength(0)
    expect(await ids()).toEqual(['q1', 'q2'])

    // Its ID sorts first, so the book is back before the older ones are looked at.
    await db.quotes.put({ ...quote, id: 'a0' })
    await bridge.copy()
    await bridge.copy()
    expect(await ids()).toEqual(['a0', 'q1', 'q2'])
    expect(
      only(library)
        .quotes?.map((q) => q.id)
        .toSorted(),
    ).toEqual(['a0', 'q1', 'q2'])
    expect(only(library).quotes?.find((q) => q.id === 'q2')?.note).toBe('Mine')

    // One deleted in the new item is still deleted in the reader.
    await library.removeQuote(only(library).id, 'q1')
    await bridge.copy()
    expect(await ids()).toEqual(['a0', 'q2'])
  })

  it('keeps them when it was taken out before this was looked after', async () => {
    const { library, bridge } = await open()
    await db.quotes.put(quote)
    await db.settings.put({
      key: 'library.bridge',
      value: { books: ['pg1727'], quotes: { q1: '' } },
    })
    await db.quotes.put({ ...quote, id: 'a0' })
    await bridge.copy()
    expect(await ids()).toEqual(['a0', 'q1'])
    expect(only(library).quotes).toHaveLength(2)
  })
})

describe('reading a book again', () => {
  const finish = async () => {
    const { library, bridge } = await open()
    await db.shelf.put(SHELF)
    await db.bookmarks.put(place(1, 9))
    await bridge.copy(true)
    expect(only(library).status).toBe('done')
    return { library, bridge, id: only(library).id }
  }

  it('starts it from the beginning, and doesn’t finish it again at once', async () => {
    const { library, bridge, id } = await finish()
    await library.update(id, { status: 'in-progress' })
    await bridge.copy(true)
    await bridge.copy(true)
    expect(only(library).status).toBe('in-progress')
    expect(await db.bookmarks.get('pg1727')).toMatchObject({
      chapterIndex: 0,
      block: 0,
      offset: 0,
      percent: 0,
    })
    // And reaching the end again does.
    await db.bookmarks.put({ ...place(1, 9), updatedAt: Date.now() + 1000 })
    await bridge.copy(true)
    expect(only(library).status).toBe('done')
  })

  it('keeps the place of someone already partway through it again', async () => {
    const { library, bridge, id } = await finish()
    await db.bookmarks.put(place(0.4, 10))
    await bridge.copy(true)
    await library.update(id, { status: 'in-progress' })
    await bridge.copy(true)
    expect(await db.bookmarks.get('pg1727')).toMatchObject({ chapterIndex: 1, percent: 0.4 })
    expect(only(library).status).toBe('in-progress')
  })
})

describe('reads, goals and reviews', () => {
  it('dates a read when it starts and ends, and invents no dates', async () => {
    const { library } = await open()
    const id = await library.addManual({ type: 'book', title: 'Emma', people: ['Jane Austen'] })
    await library.update(id, { status: 'done' })
    expect(library.getItem(id)?.reads).toBeUndefined()
    await library.update(id, { status: 'in-progress' })
    await library.update(id, { status: 'done' })
    const [read] = library.getItem(id)!.reads!
    expect(read!.started).toBe(read!.finished)
    const reads = [{ id: 'a', started: '2026-02-02', finished: '2026-02-01' }]
    await expect(library.update(id, { reads })).rejects.toThrow('before')
  })

  it('keeps goals and finds words in reviews and series', async () => {
    const fs = new MemoryFileStore()
    const SQL = await initSqlJs()
    const library = await Library.open(fs, SQL)
    const id = await library.addManual({ type: 'book', title: 'Dune', people: [] })
    await library.update(id, { review: 'Sandy', pages: 600, series: { name: 'Dune Chronicles' } })
    await library.setGoal(2027, 24)
    const again = await Library.open(fs, SQL)
    expect(again.problems).toEqual([])
    expect(again.goal(2027)).toBe(24)
    expect(again.query({ text: 'sandy' })).toHaveLength(1)
    expect(again.query({ text: 'chronicles' })).toHaveLength(1)
    await again.setGoal(2027, null)
    expect(again.goal(2027)).toBeUndefined()
  })

  it('merges reads and progress from two devices without asking', async () => {
    const { library } = await open()
    const id = await library.addManual({ type: 'book', title: 'Emma', people: [] })
    const base = library.getItem(id)!
    const at = (t: string, percent: number) => ({ percent, updatedAt: t })
    const text = (more: object) => JSON.stringify({ ...base, ...more })
    const out = mergeLibraryFile({
      path: `items/${id}.json`,
      base: text({ reads: [{ id: 'r', started: '2026-01-01' }] }),
      ours: text({
        reads: [{ id: 'r', started: '2026-01-01', finished: '2026-02-01' }],
        progress: at('2026-01-05T00:00:00.000Z', 90),
      }),
      theirs: text({
        reads: [{ id: 'r', started: '2026-01-02' }],
        progress: at('2026-01-06T00:00:00.000Z', 95),
      }),
    })
    expect(out.conflicts).toEqual([])
    expect(JSON.parse(out.content!)).toMatchObject({
      reads: [{ id: 'r', started: '2026-01-02', finished: '2026-02-01' }],
      progress: { percent: 95 },
    })
  })
})
