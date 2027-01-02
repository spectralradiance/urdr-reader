import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { FLAGGED_GROUP, type Item, type Quote } from '../model/types.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { toFileText } from '../storage/files.ts'
import { mergeItemFiles, mergeLibraryFile } from '../sync/mergeRecords.ts'
import { Library, ValidationError, type ImportRecord } from './library.ts'
import { ANY_OPTION } from './sqlIndex.ts'

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})

async function setup() {
  const fs = new MemoryFileStore()
  let n = 0
  let minute = 0
  const library = await Library.open(fs, SQL, {
    newId: () => `id-${++n}`,
    now: () => new Date(Date.UTC(2026, 11, 23, 12, minute++)),
  })
  const dune = await library.addManual({ type: 'book', title: 'Dune', people: ['Frank Herbert'] })
  const solaris = await library.addManual({ type: 'book', title: 'Solaris', people: ['Lem'] })
  const field = await library.addField({ name: 'Used in', options: ['UM 1', 'UM 2'] })
  return { fs, library, dune, solaris, field }
}
const titles = (rows: { title: string }[]) => rows.map((r) => r.title)

describe('ownership and links', () => {
  it('saves, filters and clears them, and refuses a link that isn’t a web address', async () => {
    const { fs, library, dune } = await setup()
    await library.update(dune, { ownership: 'wishlist', link: 'https://example.com/dune' })
    const reopened = await Library.open(fs, SQL)
    expect(titles(reopened.query({ ownership: 'wishlist' }))).toEqual(['Dune'])
    expect(reopened.getItem(dune)?.link).toBe('https://example.com/dune')
    await expect(library.update(dune, { link: 'javascript:alert(1)' })).rejects.toThrow(
      ValidationError,
    )
    await library.update(dune, { ownership: null, link: null })
    expect(library.getItem(dune)).toMatchObject({ ownership: undefined, link: undefined })
  })
})

describe('editing people', () => {
  it('replaces credits and drops people no one else credits', async () => {
    const { fs, library, dune } = await setup()
    await library.update(dune, {
      credits: [
        { name: 'lem', role: 'author' },
        { name: 'New Person', role: 'translator' },
      ],
    })
    const reopened = await Library.open(fs, SQL)
    expect(reopened.people().map((p) => [p.person.name, p.count])).toEqual([
      ['Lem', 2],
      ['New Person', 1],
    ])
    expect(reopened.getItem(dune)?.editedFields).toEqual(['credits'])
  })
})

describe('categorizing people', () => {
  it('sets many at once, keeps one spelling, filters items and survives a restart', async () => {
    const { fs, library, dune } = await setup()
    const [herbert, lem] = library.people().map((p) => p.person.id)
    await library.categorize([herbert!], () => ['Novelist', ' American '])
    await library.categorize([herbert!, lem!], (c) => [...c, 'novelist'])
    expect(library.personCategories()).toEqual([
      { name: 'American', count: 1 },
      { name: 'Novelist', count: 2 },
    ])
    const reopened = await Library.open(fs, SQL)
    expect(reopened.problems).toEqual([])
    expect(titles(reopened.query({ personCategory: 'american' }))).toEqual(['Dune'])
    expect(reopened.query({ personCategory: 'Novelist' })).toHaveLength(2)

    await reopened.categorize([herbert!], () => [])
    expect(reopened.getPerson(herbert!)?.categories).toBeUndefined()
    expect(titles(reopened.query({ personCategory: 'Novelist' }))).toEqual(['Solaris'])
    expect(reopened.creditsOf(reopened.getItem(dune)!)[0]?.person.name).toBe('Frank Herbert')
  })

  it('merges categories changed on two devices', () => {
    const file = (categories: string[]) =>
      toFileText({ v: 1, id: 'p', name: 'Dante', categories, externalIds: {} })
    const out = mergeLibraryFile({
      path: 'people/p.json',
      base: file(['Poet', 'Old']),
      ours: file(['Poet', 'Old', 'Italian']),
      theirs: file(['Poet', 'Medieval']),
    })
    expect(JSON.parse(out.content!).categories).toEqual(['Poet', 'Italian', 'Medieval'])
  })
})

describe('the user’s own fields', () => {
  it('filters by an option or any, on the item or one of its quotes', async () => {
    const { fs, library, dune, solaris, field } = await setup()
    await library.update(dune, { fields: { [field.id]: ['um 1'] } })
    await library.saveQuote(solaris, { text: 'We want mirrors.', fields: { [field.id]: ['UM 2'] } })
    const reopened = await Library.open(fs, SQL)
    expect(reopened.problems).toEqual([])
    expect(reopened.getItem(dune)?.fields).toEqual({ [field.id]: ['UM 1'] })
    expect(titles(reopened.query({ fields: { [field.id]: 'UM 1' } }))).toEqual(['Dune'])
    expect(titles(reopened.query({ fields: { [field.id]: 'UM 2' } }))).toEqual(['Solaris'])
    expect(reopened.query({ fields: { [field.id]: ANY_OPTION } })).toHaveLength(2)
    expect(titles(reopened.query({ text: 'mirrors' }))).toEqual(['Solaris'])
  })

  it('adds a newly typed option to the field', async () => {
    const { library, dune, field } = await setup()
    await library.update(dune, { fields: { [field.id]: ['EU 3'] } })
    expect(library.fields()[0]?.options).toEqual(['UM 1', 'UM 2', 'EU 3'])
  })

  it('renames, moves and deletes options and fields everywhere they’re used', async () => {
    const { fs, library, dune, field } = await setup()
    await library.update(dune, { fields: { [field.id]: ['UM 1', 'UM 2'] } })
    await library.saveQuote(dune, { text: 'Fear is', fields: { [field.id]: ['UM 1'] } })
    await library.changeOption(field.id, 'UM 1', 'One')
    await library.moveOptionUp(field.id, 'UM 2')
    expect(library.fields()[0]?.options).toEqual(['UM 2', 'One'])
    expect(library.getItem(dune)?.fields).toEqual({ [field.id]: ['One', 'UM 2'] })
    expect(library.getItem(dune)?.quotes?.[0]?.fields).toEqual({ [field.id]: ['One'] })
    await expect(library.changeOption(field.id, 'One', 'um 2')).rejects.toThrow(ValidationError)

    await library.removeField(field.id)
    const reopened = await Library.open(fs, SQL)
    expect(reopened.fields()).toEqual([])
    expect(reopened.getItem(dune)?.fields).toBeUndefined()
    expect(reopened.getItem(dune)?.quotes?.[0]?.text).toBe('Fear is')
  })

  it('refuses two fields with one name', async () => {
    const { library } = await setup()
    await expect(library.addField({ name: ' used IN ' })).rejects.toThrow(ValidationError)
  })
})

describe('putting items in categories', () => {
  it('adds and removes many at once, in loose categories and in groups', async () => {
    const { fs, library, dune, solaris, field } = await setup()
    await library.setCategory([dune], { name: 'Sci-fi' }, true)
    await library.setCategory([dune, solaris], { name: ' sci-FI ' }, true)
    await library.setCategory([dune, solaris], { fieldId: field.id, name: 'UM 1' }, true)
    await library.setCategory([solaris], { fieldId: field.id, name: 'um 1' }, false)
    const reopened = await Library.open(fs, SQL)
    expect(reopened.tags()).toEqual([{ name: 'Sci-fi', count: 2 }])
    expect(titles(reopened.query({ fields: { [field.id]: 'UM 1' } }))).toEqual(['Dune'])
    await expect(library.setCategory([dune], { name: ' ' }, true)).rejects.toThrow(ValidationError)
    await expect(library.setCategory([dune], { name: 'x'.repeat(41) }, true)).rejects.toThrow('40')
  })

  it('leaves items that are already in alone', async () => {
    const { library, dune } = await setup()
    await library.setCategory([dune], { name: 'A' }, true)
    const before = library.getItem(dune)
    await library.setCategory([dune], { name: 'a' }, true)
    expect(library.getItem(dune)).toBe(before)
  })

  it('sets read status and ownership on many', async () => {
    const { library, dune, solaris } = await setup()
    await library.updateMany([dune, solaris], { status: 'done', ownership: 'owned' })
    expect(library.query({ status: 'done', ownership: 'owned' })).toHaveLength(2)
  })
})

describe('quotes', () => {
  it('adds, edits and removes them', async () => {
    const { library, dune } = await setup()
    await library.saveQuote(dune, { text: ' Fear is the mind-killer. ', location: 'p. 8' })
    const quote = library.quotes()[0]!.quote
    expect(quote).toMatchObject({ text: 'Fear is the mind-killer.', location: 'p. 8' })
    await library.saveQuote(dune, { id: quote.id, text: 'Fear is', note: 'Short' })
    expect(library.quotes().map((q) => q.quote.text)).toEqual(['Fear is'])
    await expect(library.saveQuote(dune, { text: '  ' })).rejects.toThrow(ValidationError)
    await library.removeQuote(dune, quote.id)
    expect(library.getItem(dune)?.quotes).toBeUndefined()
  })
})

describe('importing many', () => {
  const row = (title: string, name: string, fields: Record<string, string[]>): ImportRecord => ({
    type: 'book',
    title,
    credits: [{ name, role: 'author' }],
    status: 'none',
    tags: [],
    fields,
  })

  it('adds new rows, reuses people and fields, and skips what’s there', async () => {
    const { fs, library, field } = await setup()
    const rows = [
      row('dune', 'frank herbert', { 'Used in': ['UM 9'] }),
      row('Dune Messiah', 'Frank Herbert', { 'used in': ['UM 10', 'UM 3'], Shelf: ['Attic'] }),
    ]
    const result = await library.importMany(rows, [{ name: 'Shelf', showInList: false }])
    expect(result).toEqual({ added: 1, filled: [], skipped: ['dune'] })
    expect((await library.importMany(rows)).added).toBe(0)

    const reopened = await Library.open(fs, SQL)
    expect(reopened.items()).toHaveLength(3)
    expect(await fs.list('people')).toHaveLength(2)
    expect(reopened.fields().map((f) => [f.name, f.options, f.showInList])).toEqual(
      expect.arrayContaining([
        ['Used in', ['UM 1', 'UM 2', 'UM 3', 'UM 10'], true],
        ['Shelf', ['Attic'], false],
      ]),
    )
    expect(titles(reopened.query({ fields: { [field.id]: 'UM 10' } }))).toEqual(['Dune Messiah'])
  })

  it('fills only blanks on items already there, and can leave new rows out', async () => {
    const { fs, library, dune, solaris } = await setup()
    await library.update(dune, { link: 'https://example.com/mine', notes: 'Mine', status: 'done' })
    const cover = 'https://covers.openlibrary.org/b/id/1-M.jpg'
    const found = {
      link: 'https://openlibrary.org/works/OL1W',
      coverUrl: cover,
      externalIds: { openLibrary: 'OL1W' },
      notes: 'Theirs',
    }
    const rows = [
      { ...row('Dune', 'Frank Herbert', {}), ...found },
      row('Solaris', 'Lem', {}),
      { ...row('New', 'X', {}), ...found },
    ]
    const only = { add: false, fill: true }
    expect(await library.importMany(rows, [], undefined, only)).toEqual({
      added: 0,
      filled: ['Dune'],
      skipped: ['Solaris', 'New'],
    })
    const reopened = await Library.open(fs, SQL)
    expect(reopened.getItem(dune)).toMatchObject({
      link: 'https://example.com/mine',
      coverUrl: cover,
      externalIds: { openLibrary: 'OL1W' },
      notes: 'Mine',
      status: 'done',
    })
    expect(reopened.getItem(solaris)?.coverUrl).toBeUndefined()
    expect((await library.importMany(rows, [], undefined, only)).filled).toEqual([])
  })

  it('checks every row before writing any', async () => {
    const { fs, library } = await setup()
    const before = fs.files.size
    const bad = { ...row('Bad', 'X', {}), link: 'nope' }
    await expect(library.importMany([row('Good', 'Y', {}), bad])).rejects.toThrow('“Bad”')
    expect(fs.files.size).toBe(before)
  })
})

describe('merging two devices', () => {
  const at = (m: number) => new Date(Date.UTC(2026, 11, 23, 11, m)).toISOString()
  const quote = (id: string, text: string, m = 0, fields?: Quote['fields']): Quote => ({
    id,
    text,
    fields,
    createdAt: at(0),
    updatedAt: at(m),
  })
  const item = (m: number, quotes: Quote[], used: string[]): string =>
    toFileText({
      v: 1,
      id: 'a',
      type: 'book',
      title: 'Dune',
      status: 'todo',
      externalIds: {},
      credits: [],
      tags: [],
      editedFields: [],
      fields: { f: used },
      quotes,
      createdAt: at(0),
      updatedAt: at(m),
    } satisfies Item)

  it('keeps quotes and options added on each, and the later edit of one quote', () => {
    const out = mergeItemFiles({
      path: 'items/a.json',
      base: item(0, [quote('q', 'old'), quote('gone', 'x')], ['UM 1']),
      ours: item(
        1,
        [quote('q', 'mine', 1), quote('gone', 'x'), quote('o', 'ours')],
        ['UM 1', 'UM 2'],
      ),
      theirs: item(2, [quote('q', 'theirs', 2, { f: ['UM 5'] }), quote('t', 'new')], []),
    })
    const merged = JSON.parse(out.content!) as Item
    expect(merged.quotes?.map((q) => q.text)).toEqual(['theirs', 'ours', 'new'])
    expect(merged.quotes?.[0]?.fields).toEqual({ f: ['UM 5'] })
    expect(merged.fields).toEqual({ f: ['UM 2'] })
    expect(out.conflicts).toMatchObject([{ field: 'quotes', kept: 'theirs', other: 'mine' }])
  })

  it('combines options added to one field on both', () => {
    const def = (m: number, name: string, options: string[]) =>
      toFileText({
        v: 1,
        id: 'f',
        name,
        options,
        showInList: true,
        createdAt: at(0),
        updatedAt: at(m),
      })
    const out = mergeLibraryFile({
      path: 'fields/f.json',
      base: def(0, 'Used', ['a']),
      ours: def(1, 'Used', ['a', 'b']),
      theirs: def(2, 'Used in', ['a', 'c']),
    })
    expect(JSON.parse(out.content!)).toMatchObject({ name: 'Used in', options: ['a', 'b', 'c'] })
  })
})

describe('editing a category', () => {
  it('moves it between groups with its books and quotes', async () => {
    const { fs, library, dune, solaris, field } = await setup()
    const other = await library.addField({ name: 'deasil.org', options: ['Cascadia'] })
    await library.setCategory([dune, solaris], { fieldId: field.id, name: 'UM 1' }, true)
    await library.setCategory([dune], { fieldId: field.id, name: 'UM 2' }, true)
    await library.saveQuote(solaris, { text: 'Hm', fields: { [field.id]: ['UM 1'] } })
    const from = { fieldId: field.id, name: 'UM 1' }
    const made = await library.editCategory(from, { fieldId: other.id, name: 'Beginnings' })
    expect(made).toEqual({ fieldId: other.id, name: 'Beginnings' })

    const again = await Library.open(fs, SQL)
    expect(again.fields().map((f) => f.options)).toEqual([['UM 2'], ['Cascadia', 'Beginnings']])
    expect(again.getItem(dune)?.fields).toEqual({
      [field.id]: ['UM 2'],
      [other.id]: ['Beginnings'],
    })
    expect(again.getItem(solaris)?.quotes?.[0]?.fields).toEqual({ [other.id]: ['Beginnings'] })
  })

  it('moves it in and out of a group', async () => {
    const { library, dune, solaris, field } = await setup()
    await library.setCategory([dune, solaris], { name: 'Poetry' }, true)
    const grouped = { fieldId: field.id, name: 'Poetry' }
    await library.editCategory({ name: 'poetry' }, grouped)
    expect(library.tags()).toEqual([])
    expect(library.query({ fields: { [field.id]: 'Poetry' } })).toHaveLength(2)
    await library.editCategory(grouped, { name: 'Verse' })
    expect(library.tags()).toEqual([{ name: 'Verse', count: 2 }])
    expect(library.getItem(dune)?.fields?.[field.id]).toBeUndefined()
    expect(library.fields()[0]?.options).toEqual(['UM 1', 'UM 2'])
  })

  it('renames in place, even by one capital', async () => {
    const { library, dune, field } = await setup()
    await library.setCategory([dune], { name: 'poetry' }, true)
    await library.editCategory({ name: 'poetry' }, { name: 'Poetry' })
    expect(library.tags()).toEqual([{ name: 'Poetry', count: 1 }])
    await library.editCategory(
      { fieldId: field.id, name: 'UM 1' },
      { fieldId: field.id, name: 'One' },
    )
    expect(library.fields()[0]?.options).toEqual(['One', 'UM 2'])
  })

  it('refuses to merge two categories, or to drop one from quotes', async () => {
    const { library, dune, field } = await setup()
    await library.setCategory([dune], { name: 'UM 1' }, true)
    const inGroup = { fieldId: field.id, name: 'UM 1' }
    await expect(library.editCategory({ name: 'UM 1' }, inGroup)).rejects.toThrow('already')
    await library.saveQuote(dune, { text: 'Fear', fields: { [field.id]: ['UM 2'] } })
    await expect(
      library.editCategory({ fieldId: field.id, name: 'UM 2' }, { name: 'Two' }),
    ).rejects.toThrow('A quote is')
    expect(library.getItem(dune)?.quotes?.[0]?.fields).toEqual({ [field.id]: ['UM 2'] })
  })
})

describe('the best-books flag', () => {
  it('goes on and off, is kept in the file, and can be filtered by', async () => {
    const { fs, library, dune, solaris } = await setup()
    await library.update(dune, { best: true })
    const again = await Library.open(fs, SQL)
    expect(titles(again.query({ best: true }))).toEqual(['Dune'])
    await again.updateMany([dune, solaris], { best: false })
    expect(again.query({ best: true })).toEqual([])
    expect(again.getItem(dune)).not.toHaveProperty('best', true)
  })

  it('goes on with any of its categories, and takes them with it when it comes off', async () => {
    const { fs, library, dune, solaris } = await setup()
    const stamp = '2026-12-24T00:00:00.000Z'
    await library.applyFiles([
      {
        path: `fields/${FLAGGED_GROUP}.json`,
        content: toFileText({
          v: 1,
          id: FLAGGED_GROUP,
          name: 'Flagged',
          options: ['Myth', 'Science'],
          showInList: false,
          createdAt: stamp,
          updatedAt: stamp,
        }),
      },
    ])
    const myth = { fieldId: FLAGGED_GROUP, name: 'Myth' }
    await library.setCategory([dune], myth, true)
    await library.setCategory([solaris], { name: 'Novels' }, true)
    await library.editCategory({ name: 'Novels' }, { fieldId: FLAGGED_GROUP, name: 'Novels' })
    expect(titles(library.query({ best: true, sort: 'title' }))).toEqual(['Dune', 'Solaris'])
    // Out of its last category it's still flagged, just not sorted.
    await library.setCategory([dune], myth, false)
    expect(library.getItem(dune)?.best).toBe(true)
    await library.setCategory([dune], myth, true)
    await library.updateMany([dune], { best: false })
    const again = await Library.open(fs, SQL)
    expect(titles(again.query({ best: true }))).toEqual(['Solaris'])
    expect(again.query({ fields: { [FLAGGED_GROUP]: 'Myth' } })).toEqual([])
  })

  it('merges with other edits from another device', async () => {
    const { library, dune } = await setup()
    const base = library.getItem(dune)!
    const text = (more: object) => JSON.stringify({ ...base, ...more })
    const out = mergeLibraryFile({
      path: `items/${dune}.json`,
      base: text({}),
      ours: text({ best: true }),
      theirs: text({ rating: 5 }),
    })
    expect(out.conflicts).toEqual([])
    expect(JSON.parse(out.content!)).toMatchObject({ best: true, rating: 5 })
  })
})

describe('flagging a person', () => {
  it('is kept in their file beside their categories, and comes off again', async () => {
    const { fs, library, dune } = await setup()
    const id = library.getItem(dune)!.credits[0].personId
    await library.flagPerson(id, true)
    await library.categorize([id], () => ['Novelist'])
    const again = await Library.open(fs, SQL)
    expect(again.getPerson(id)).toMatchObject({ best: true, categories: ['Novelist'] })
    await again.flagPerson(id, false)
    expect((await Library.open(fs, SQL)).getPerson(id)!.best).toBeUndefined()
  })

  it('merges with another device: whichever side changed it decides', () => {
    const file = (more: object) =>
      JSON.stringify({ v: 1, id: 'p', name: 'Le Guin', externalIds: {}, ...more })
    const merged = (base: object | null, ours: object, theirs: object) =>
      JSON.parse(
        mergeLibraryFile({
          path: 'people/p.json',
          base: base && file(base),
          ours: file(ours),
          theirs: file(theirs),
        }).content!,
      )
    const on = { best: true }
    expect(merged({}, on, { categories: ['Novelist'] })).toMatchObject({
      best: true,
      categories: ['Novelist'],
    })
    expect(merged({}, {}, on).best).toBe(true)
    expect(merged(on, {}, on).best).toBeUndefined()
    expect(merged(on, on, {}).best).toBeUndefined()
    expect(merged(null, {}, on).best).toBe(true)
  })
})

describe('what musicians play', () => {
  it('is kept with them, also when no album credits them, and comes off again', async () => {
    const { fs, library, dune } = await setup()
    const id = library.getItem(dune)!.credits[0].personId
    await library.setGenres(
      [{ id, name: 'x' }, { name: 'New  Band' }],
      ['Black Metal', 'black metal'],
    )
    const again = await Library.open(fs, SQL)
    const band = again.people().find((p) => p.person.name === 'New Band')!.person
    expect([again.getPerson(id)!.genres, band.genres]).toEqual([['Black Metal'], ['Black Metal']])
    await again.setGenres([{ name: 'new band' }], [])
    const last = await Library.open(fs, SQL)
    expect(last.getPerson(band.id)!.genres).toBeUndefined()
    expect(last.people().filter((p) => p.person.name === 'New Band')).toHaveLength(1)
  })

  it('stays when their last album goes, and merges as tags do', async () => {
    const { library, dune } = await setup()
    const id = library.getItem(dune)!.credits[0].personId
    await library.setGenres([{ id, name: 'x' }], ['Ambient'])
    await library.remove(dune)
    expect(library.getPerson(id)?.genres).toEqual(['Ambient'])
    const file = (genres?: string[]) =>
      toFileText({ v: 1, id: 'p', name: 'A Band', genres, externalIds: {} })
    const out = mergeLibraryFile({
      path: 'people/p.json',
      base: file(['Metal']),
      ours: file(['Black Metal']),
      theirs: file(['Metal', 'Ambient']),
    })
    expect(JSON.parse(out.content!).genres).toEqual(['Black Metal', 'Ambient'])
  })
})

describe('what belongs in a category', () => {
  it('is kept for grouped and loose ones, and goes along with them', async () => {
    const { fs, library, dune, field } = await setup()
    await library.update(dune, { tags: ['Desert'] })
    await library.describeCategories(field.id, {
      'UM 1': ' Stories of the whole ',
      'UM 2': 'Order',
    })
    await library.describeCategories(undefined, { desert: 'Dry places' })
    const reopened = await Library.open(fs, SQL)
    expect(reopened.fields().map((f) => f.name)).toEqual(['Used in'])
    expect(reopened.descriptionOf({ name: 'Desert' })).toBe('Dry places')
    expect(reopened.descriptionOf({ fieldId: field.id, name: 'UM 1' })).toBe('Stories of the whole')

    await library.changeOption(field.id, 'UM 1', 'UM One')
    await library.changeOption(field.id, 'UM 2', null)
    expect(library.fields()[0].descriptions).toEqual({ 'UM One': 'Stories of the whole' })
    await library.editCategory({ name: 'Desert' }, { fieldId: field.id, name: 'Sand' })
    expect(library.descriptionOf({ name: 'Desert' })).toBe('')
    expect(library.descriptionOf({ fieldId: field.id, name: 'Sand' })).toBe('Dry places')
    await library.describeCategories(field.id, { Sand: '', 'UM One': '' })
    expect(library.fields()[0].descriptions).toBeUndefined()
  })

  it('merges one by one between devices', async () => {
    const { library, field } = await setup()
    await library.describeCategories(field.id, { 'UM 1': 'a', 'UM 2': 'b' })
    const base = library.fields()[0]
    const as = (descriptions: Record<string, string>) => toFileText({ ...base, descriptions })
    const { content } = mergeLibraryFile({
      path: `fields/${field.id}.json`,
      base: as({ 'UM 1': 'a', 'UM 2': 'b' }),
      ours: as({ 'UM 1': 'a2', 'UM 2': 'b' }),
      theirs: as({ 'UM 1': 'a' }),
    })
    expect(JSON.parse(content!).descriptions).toEqual({ 'UM 1': 'a2' })
  })
})
