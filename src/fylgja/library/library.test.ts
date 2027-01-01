import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ResultDetails } from '../sources/provider.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { parseItem } from '../storage/files.ts'
import { Library } from './library.ts'

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})

const dune: ResultDetails = {
  sourceId: 'OL893414W',
  type: 'book',
  title: 'Dune',
  year: 1965,
  coverUrl: 'https://covers.openlibrary.org/b/id/11481354-M.jpg',
  byline: 'Frank Herbert',
  externalIds: { openLibrary: 'OL893414W' },
  credits: [{ name: 'Frank Herbert', role: 'author', externalIds: { openLibrary: 'OL79034A' } }],
  subjects: ['Science fiction'],
}

const messiah: ResultDetails = {
  ...dune,
  sourceId: 'OL893461W',
  title: 'Dune Messiah',
  year: 1969,
  externalIds: { openLibrary: 'OL893461W' },
}

function options() {
  let n = 0
  let minute = 0
  return {
    newId: () => `id-${++n}`,
    now: () => new Date(Date.UTC(2026, 10, 30, 12, minute++)),
  }
}

describe('Library', () => {
  it('keeps where an album is on Bandcamp, without losing a link the user gave', async () => {
    const fs = new MemoryFileStore()
    const library = await Library.open(fs, SQL, options())
    const mantle: ResultDetails = {
      ...dune,
      type: 'album',
      title: 'The Mantle',
      externalIds: { musicBrainz: 'mb' },
      credits: [{ name: 'Agalloch', role: 'artist', externalIds: {} }],
    }
    const { id } = await library.save(mantle)
    await library.linkBandcamp(id, { id: 'album/1', url: 'https://a.bandcamp.com/album/b' })
    expect(parseItem(fs.files.get(`items/${id}.json`)!)).toMatchObject({
      title: 'The Mantle',
      link: 'https://a.bandcamp.com/album/b',
      externalIds: { musicBrainz: 'mb', bandcamp: 'album/1' },
    })
    await library.linkBandcamp(id, { id: 'album/9', url: 'https://a.bandcamp.com/album/z' })
    expect(library.getItem(id)).toMatchObject({
      link: 'https://a.bandcamp.com/album/z',
      externalIds: { bandcamp: 'album/9' },
    })
    await library.update(id, { link: 'https://example.com/mine' })
    await library.linkBandcamp(id, { id: 'album/2', url: 'https://a.bandcamp.com/album/c' })
    expect(library.getItem(id)).toMatchObject({
      link: 'https://example.com/mine',
      externalIds: { bandcamp: 'album/2' },
    })
  })

  it('saves a book as files and finds it again after a restart', async () => {
    const fs = new MemoryFileStore()
    const library = await Library.open(fs, SQL, options())
    const { id, created } = await library.save(dune)
    expect(created).toBe(true)

    expect([...fs.files.keys()].toSorted()).toEqual([`items/${id}.json`, 'people/id-1.json'])
    const item = parseItem(fs.files.get(`items/${id}.json`)!)
    expect(item).toMatchObject({
      title: 'Dune',
      status: 'todo',
      credits: [{ personId: 'id-1', role: 'author' }],
      createdAt: '2026-11-30T12:00:00.000Z',
    })

    // A restart: a new index built only from the files.
    const reopened = await Library.open(fs, SQL)
    expect(reopened.problems).toEqual([])
    expect(reopened.items()).toEqual([
      {
        id,
        type: 'book',
        title: 'Dune',
        year: 1965,
        coverUrl: dune.coverUrl,
        status: 'todo',
        rating: undefined,
        people: ['Frank Herbert'],
        tags: [],
      },
    ])
    expect(reopened.findItem({ openLibrary: 'OL893414W' })).toBe(id)
  })

  it("doesn't duplicate an item or a person", async () => {
    const fs = new MemoryFileStore()
    const library = await Library.open(fs, SQL, options())
    const first = await library.save(dune)
    // Two saves at once, as from a double click.
    const [again, twice] = await Promise.all([library.save(dune), library.save(dune)])
    expect(again).toEqual({ id: first.id, created: false })
    expect(twice).toEqual({ id: first.id, created: false })

    await library.save(messiah)
    expect(await fs.list('people')).toHaveLength(1)
    expect(library.items().map((i) => i.title)).toEqual(['Dune Messiah', 'Dune'])
  })

  it('notifies subscribers when an item is saved', async () => {
    const library = await Library.open(new MemoryFileStore(), SQL)
    let calls = 0
    library.subscribe(() => calls++)
    const before = library.items()
    await library.save(dune)
    expect(calls).toBe(1)
    expect(library.items()).not.toBe(before)
  })

  it('skips unreadable files and reports them', async () => {
    const fs = new MemoryFileStore()
    await (await Library.open(fs, SQL, options())).save(dune)
    await fs.write('items/broken.json', '{ not json')
    await fs.write('items/future.json', JSON.stringify({ v: 2, id: 'future' }))
    await fs.write('items/notes.txt', 'ignored')

    const reopened = await Library.open(fs, SQL)
    expect(reopened.items()).toHaveLength(1)
    expect(reopened.problems.map((p) => p.path)).toEqual(['items/broken.json', 'items/future.json'])
    expect(reopened.problems[1]?.message).toMatch(/format version 2/)
  })
})
