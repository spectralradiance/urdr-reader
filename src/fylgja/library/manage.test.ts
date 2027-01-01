import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ResultDetails } from '../sources/provider.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { parseItem } from '../storage/files.ts'
import { Library, ValidationError, normalizeTags } from './library.ts'

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})

const book = (
  id: string,
  title: string,
  year: number,
  author = 'Frank Herbert',
): ResultDetails => ({
  sourceId: id,
  type: 'book',
  title,
  year,
  externalIds: { openLibrary: id },
  credits: [{ name: author, role: 'author', externalIds: { openLibrary: `A-${author}` } }],
  subjects: [],
})

async function setup() {
  const fs = new MemoryFileStore()
  let n = 0
  let minute = 0
  const library = await Library.open(fs, SQL, {
    newId: () => `id-${++n}`,
    now: () => new Date(Date.UTC(2026, 10, 30, 12, minute++)),
  })
  return { fs, library }
}

const titles = (rows: { title: string }[]) => rows.map((r) => r.title)

describe('normalizeTags', () => {
  it('trims, folds spaces and drops repeats ignoring case', () => {
    expect(normalizeTags(['  Sci  fi ', 'sci fi', '', 'Space', 'x'.repeat(50)])).toEqual([
      'Sci fi',
      'Space',
      'x'.repeat(40),
    ])
  })
})

describe('editing', () => {
  it('saves status, rating, notes and tags to the file, and keeps them after a restart', async () => {
    const { fs, library } = await setup()
    const { id } = await library.save(book('OL1W', 'Dune', 1965))
    await library.update(id, {
      status: 'done',
      rating: 5,
      notes: 'Reread it.',
      tags: ['Sci-fi', ' classic '],
    })

    const file = parseItem(fs.files.get(`items/${id}.json`)!)
    expect(file).toMatchObject({
      status: 'done',
      rating: 5,
      notes: 'Reread it.',
      tags: ['Sci-fi', 'classic'],
      editedFields: [],
    })
    expect(file.updatedAt > file.createdAt).toBe(true)

    const reopened = await Library.open(fs, SQL)
    expect(reopened.items()[0]).toMatchObject({
      status: 'done',
      rating: 5,
      tags: ['classic', 'Sci-fi'],
    })
  })

  it('clears optional fields with null or empty text', async () => {
    const { library } = await setup()
    const { id } = await library.save(book('OL1W', 'Dune', 1965))
    await library.update(id, { rating: 4, notes: 'x' })
    const cleared = await library.update(id, { rating: null, notes: '   ' })
    expect(cleared.rating).toBeUndefined()
    expect(cleared.notes).toBeUndefined()
  })

  it('records hand edits to fields a refresh could overwrite', async () => {
    const { library } = await setup()
    const { id } = await library.save(book('OL1W', 'Dune', 1965))
    // The same title again isn't an edit.
    let item = await library.update(id, { title: 'Dune', year: 1966 })
    expect(item.editedFields).toEqual(['year'])
    item = await library.update(id, { title: 'Dune (1965)', coverUrl: 'https://example.com/c.jpg' })
    expect(item.editedFields.toSorted()).toEqual(['coverUrl', 'title', 'year'])
  })

  it('rejects bad values without touching the file', async () => {
    const { fs, library } = await setup()
    const { id } = await library.save(book('OL1W', 'Dune', 1965))
    const before = fs.files.get(`items/${id}.json`)
    await expect(library.update(id, { rating: 6 })).rejects.toThrow(ValidationError)
    await expect(library.update(id, { title: '  ' })).rejects.toThrow(ValidationError)
    await expect(library.update(id, { year: 1965.5 })).rejects.toThrow(ValidationError)
    await expect(library.update(id, { coverUrl: 'javascript:alert(1)' })).rejects.toThrow(
      ValidationError,
    )
    expect(fs.files.get(`items/${id}.json`)).toBe(before)
  })
})

describe('removing', () => {
  it('deletes the item and only the people no one else credits', async () => {
    const { fs, library } = await setup()
    const dune = await library.save(book('OL1W', 'Dune', 1965))
    const messiah = await library.save(book('OL2W', 'Dune Messiah', 1969))
    const other = await library.save(book('OL3W', 'Solaris', 1961, 'Stanisław Lem'))

    await library.remove(dune.id)
    expect(await fs.list('people')).toHaveLength(2) // Herbert is still credited on Messiah
    await library.remove(other.id)
    expect(await fs.list('people')).toHaveLength(1)
    expect(titles(library.items())).toEqual(['Dune Messiah'])
    expect(library.findItem({ openLibrary: 'OL1W' })).toBeUndefined()

    const reopened = await Library.open(fs, SQL)
    expect(reopened.problems).toEqual([])
    expect(reopened.items().map((i) => i.id)).toEqual([messiah.id])
  })
})

describe('adding by hand', () => {
  it('creates an item without source IDs, reusing people with the same name', async () => {
    const { fs, library } = await setup()
    await library.save(book('OL1W', 'Dune', 1965))
    const id = await library.addManual({
      type: 'book',
      title: '  Unpublished Herbert  ',
      year: 1990,
      people: ['frank herbert', ' Brian  Herbert ', ''],
    })
    const item = library.getItem(id)!
    expect(item).toMatchObject({ title: 'Unpublished Herbert', externalIds: {}, status: 'todo' })
    expect(library.creditsOf(item).map((c) => [c.person.name, c.role])).toEqual([
      ['Frank Herbert', 'author'],
      ['Brian Herbert', 'author'],
    ])
    expect(await fs.list('people')).toHaveLength(2)
  })

  it('gives creators the role that fits the media', async () => {
    const { library } = await setup()
    const id = await library.addManual({ type: 'movie', title: 'Home video', people: ['Me'] })
    expect(library.getItem(id)!.credits[0]?.role).toBe('director')
  })

  it('needs a title and a sensible year and cover', async () => {
    const { library } = await setup()
    await expect(library.addManual({ type: 'book', title: ' ', people: [] })).rejects.toThrow(
      'A title is needed.',
    )
    await expect(
      library.addManual({ type: 'book', title: 'X', year: -1, people: [] }),
    ).rejects.toThrow(ValidationError)
    await expect(
      library.addManual({ type: 'book', title: 'X', people: [], coverUrl: 'file:///c.jpg' }),
    ).rejects.toThrow(ValidationError)
  })
})

async function stocked() {
  const { library } = await setup()
  const dune = await library.save(book('OL1W', 'Dune', 1965))
  const solaris = await library.save(book('OL3W', 'Solaris', 1961, 'Stanisław Lem'))
  const ok = await library.save({
    sourceId: 'mb1',
    type: 'album',
    title: 'OK Computer',
    year: 1997,
    externalIds: { musicBrainz: 'mb1' },
    credits: [{ name: 'Radiohead', role: 'artist', externalIds: { musicBrainz: 'r' } }],
    subjects: [],
  })
  const manual = await library.addManual({ type: 'book', title: '100% Pure_Fiction', people: [] })
  await library.update(dune.id, { status: 'done', rating: 4, tags: ['Sci-fi', 'desert'] })
  await library.update(solaris.id, { rating: 5, tags: ['sci-fi'], notes: 'An ocean that thinks' })
  await library.update(ok.id, { status: 'in-progress', tags: ['1990s'] })
  return { library, ids: { dune, solaris, ok, manual } }
}

describe('filtering and sorting', () => {
  it('filters by type, status and tag (ignoring case)', async () => {
    const { library } = await stocked()
    expect(titles(library.query({ type: 'album' }))).toEqual(['OK Computer'])
    expect(titles(library.query({ status: 'done' }))).toEqual(['Dune'])
    expect(titles(library.query({ tag: 'SCI-FI', sort: 'title' }))).toEqual(['Dune', 'Solaris'])
    expect(titles(library.query({ type: 'book', status: 'todo', sort: 'title' }))).toEqual([
      '100% Pure_Fiction',
      'Solaris',
    ])
  })

  it('finds words in titles, names and notes, with % and _ taken literally', async () => {
    const { library } = await stocked()
    expect(titles(library.query({ text: 'radio' }))).toEqual(['OK Computer'])
    expect(titles(library.query({ text: 'ocean' }))).toEqual(['Solaris'])
    expect(titles(library.query({ text: 'lem' }))).toEqual(['Solaris'])
    expect(titles(library.query({ text: '100%' }))).toEqual(['100% Pure_Fiction'])
    expect(titles(library.query({ text: '_' }))).toEqual(['100% Pure_Fiction'])
    expect(titles(library.query({ text: '%' }))).toEqual(['100% Pure_Fiction'])
  })

  it('sorts by added, title, year and rating, unknowns last', async () => {
    const { library } = await stocked()
    expect(titles(library.query({}))).toEqual([
      '100% Pure_Fiction',
      'OK Computer',
      'Solaris',
      'Dune',
    ])
    expect(titles(library.query({ sort: 'title' }))).toEqual([
      '100% Pure_Fiction',
      'Dune',
      'OK Computer',
      'Solaris',
    ])
    expect(titles(library.query({ sort: 'year' }))).toEqual([
      'OK Computer',
      'Dune',
      'Solaris',
      '100% Pure_Fiction',
    ])
    expect(titles(library.query({ sort: 'rating' }))).toEqual([
      'Solaris',
      'Dune',
      '100% Pure_Fiction',
      'OK Computer',
    ])

    // The other way round, those with nothing to go by are still last.
    for (const sort of ['year', 'rating'] as const) {
      const usual = library.query({ sort })
      const back = library.query({ sort, reverse: true })
      const known = (rows: typeof usual) => rows.filter((r) => r[sort] !== undefined)
      expect(known(back).map((r) => r[sort])).toEqual(
        known(usual)
          .map((r) => r[sort])
          .toReversed(),
      )
      expect(back.slice(0, known(back).length)).toEqual(known(back))
    }
  })

  it('counts tags across items, merging case, and drops unused ones', async () => {
    const { library, ids } = await stocked()
    expect(library.tags()).toEqual([
      { name: '1990s', count: 1 },
      { name: 'desert', count: 1 },
      { name: 'Sci-fi', count: 2 },
    ])
    await library.update(ids.ok.id, { tags: [] })
    expect(library.tags().map((t) => t.name)).toEqual(['desert', 'Sci-fi'])
  })
})
