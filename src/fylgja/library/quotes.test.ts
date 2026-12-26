import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { toMarkdown } from '../features/quotes/markdown.ts'
import { locationFor, searchPlaces, suggestPlaces } from '../features/quotes/suggest.ts'
import type { FoundQuote } from '../sources/wikiquote.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { parsePerson, toFileText } from '../storage/files.ts'
import { mergePersonFiles } from '../sync/mergeRecords.ts'
import { Library } from './library.ts'

const passage = {
  bookId: 'pg1',
  chapterIndex: 2,
  start: { block: 1, offset: 0 },
  end: { block: 1, offset: 9 },
}

async function open() {
  const fs = new MemoryFileStore()
  const library = await Library.open(fs, await initSqlJs())
  const itemId = await library.addManual({
    type: 'book',
    title: 'The Salt Road: A Novel',
    people: ['Ada Marsh'],
  })
  const personId = library.getItem(itemId)!.credits[0]!.personId
  return {
    fs,
    library,
    item: { kind: 'item' as const, id: itemId },
    person: { kind: 'person' as const, id: personId },
  }
}

describe('quotes kept with an author', () => {
  it('are saved in their file, and there after a restart', async () => {
    const { fs, library, person } = await open()
    const source = { name: 'Wikiquote', url: 'https://en.wikiquote.org/wiki/Ada_Marsh' }
    await library.saveQuote(person, { text: ' Rivers keep time. ', source })
    const again = await Library.open(fs, await initSqlJs())
    expect(again.problems).toEqual([])
    expect(again.savedQuotes()).toMatchObject([
      { person: { name: 'Ada Marsh' }, quote: { text: 'Rivers keep time.', source } },
    ])
    // Editing the words keeps where they came from.
    const { id } = again.savedQuotes()[0]!.quote
    await again.saveQuote(person, { id, text: 'Rivers keep their time.' })
    expect(again.getPerson(person.id)!.quotes).toMatchObject([
      { id, text: 'Rivers keep their time.', source },
    ])
  })

  it('keep someone with no books here, until the last is deleted', async () => {
    const { library } = await open()
    const id = await library.personNamed('Bo  Lind')
    expect(await library.personNamed('bo lind')).toBe(id)
    await library.saveQuote({ kind: 'person', id }, { text: 'She walked on.' })
    expect(library.authors().map((a) => a.person.name)).toContain('Bo Lind')
    await library.removeQuote({ kind: 'person', id }, library.getPerson(id)!.quotes![0]!.id)
    expect(library.getPerson(id)).toBeUndefined()
  })

  it('keep a favorite even with no quotes left', async () => {
    const { library } = await open()
    const id = await library.personNamed('Bo Lind')
    await library.flagPerson(id, true)
    await library.saveQuote({ kind: 'person', id }, { text: 'She walked on.' })
    await library.removeQuote({ kind: 'person', id }, library.getPerson(id)!.quotes![0]!.id)
    expect(library.getPerson(id)).toBeDefined()
  })

  it('keep an author whose last book is removed', async () => {
    const { library, item, person } = await open()
    await library.saveQuote(person, { text: 'Rivers keep time.' })
    await library.remove(item.id)
    expect(library.savedQuotes()).toHaveLength(1)
  })
})

describe('attaching a quote', () => {
  it('moves it between an author, a book and a line, losing nothing', async () => {
    const { library, item, person } = await open()
    await library.saveQuote(person, { text: 'Every road ends in water.', note: 'Yes' })
    const { id, createdAt } = library.savedQuotes()[0]!.quote

    await library.attachQuote(person, id, item, passage, 'Chapter 3')
    expect(library.getPerson(person.id)!.quotes).toBeUndefined()
    expect(library.getItem(item.id)!.quotes).toMatchObject([
      { id, createdAt, note: 'Yes', passage, location: 'Chapter 3' },
    ])

    await library.attachQuote(item, id, item)
    expect(library.getItem(item.id)!.quotes![0]!.passage).toBeUndefined()

    await library.attachQuote(item, id, person)
    expect(library.getItem(item.id)!.quotes).toBeUndefined()
    expect(library.savedQuotes()).toMatchObject([{ owner: person, quote: { id, note: 'Yes' } }])
  })

  it('leaves the quote where it is if the new place is gone', async () => {
    const { library, person } = await open()
    await library.saveQuote(person, { text: 'Every road.' })
    const { id } = library.savedQuotes()[0]!.quote
    await expect(library.attachQuote(person, id, { kind: 'item', id: 'gone' })).rejects.toThrow(
      'no longer',
    )
    expect(library.savedQuotes()).toHaveLength(1)
  })
})

it('uses and renames the user’s own categories on an author’s quotes', async () => {
  const { library, person } = await open()
  const field = await library.addField({ name: 'Theme', options: ['Water'] })
  await library.saveQuote(person, { text: 'Rivers.', fields: { [field.id]: ['Water'] } })
  expect(library.optionCounts(field.id).get('Water')).toBe(1)
  await library.changeOption(field.id, 'Water', 'Sea')
  expect(library.savedQuotes()[0]!.quote.fields).toEqual({ [field.id]: ['Sea'] })
  await library.editCategory(
    { fieldId: field.id, name: 'Sea' },
    { fieldId: field.id, name: 'Tide' },
  )
  expect(library.savedQuotes()[0]!.quote.fields).toEqual({ [field.id]: ['Tide'] })
})

it('keeps quotes added to an author on two devices', () => {
  const at = '2026-12-25T00:00:00.000Z'
  const file = (...texts: string[]) =>
    toFileText({
      v: 1,
      id: 'p',
      name: 'Ada Marsh',
      quotes: texts.length
        ? texts.map((text) => ({ id: text, text, createdAt: at, updatedAt: at }))
        : undefined,
      externalIds: {},
    })
  const { content } = mergePersonFiles({
    path: 'people/p.json',
    base: file(),
    ours: file('One'),
    theirs: file('Two'),
  })
  expect(parsePerson(content!).quotes!.map((q) => q.text)).toEqual(['One', 'Two'])
})

describe('where a found quote belongs', () => {
  const found: FoundQuote = {
    text: 'Every road ends in water.',
    headings: ['The Salt Road (1910)'],
    source: 'Chapter 3',
    speaker: 'Ada Marsh',
    standing: 'sourced',
    page: 'Ada Marsh',
    url: 'https://en.wikiquote.org/wiki/Ada_Marsh',
  }

  it('is the book it’s from, then its author', async () => {
    const { library } = await open()
    const places = suggestPlaces(library, found)
    expect(places.map((p) => p.label)).toEqual(['The Salt Road: A Novel', 'Ada Marsh'])
    expect(locationFor(found, places[0]!)).toBe('Chapter 3')
    expect(locationFor(found, places[1]!)).toBe('The Salt Road (1910), Chapter 3')
  })

  it('says which work, for a quote from a page about one', async () => {
    const { library } = await open()
    const onWork = { ...found, speaker: undefined, page: 'The Salt Road', headings: ['Part I'] }
    const [book, author] = suggestPlaces(library, onWork)
    expect(locationFor(onWork, book!)).toBe('Part I, Chapter 3')
    expect(locationFor(onWork, author!)).toBe('The Salt Road, Part I, Chapter 3')
  })

  it('is never another author’s book of the same name', async () => {
    const { library } = await open()
    const other = suggestPlaces(library, { ...found, speaker: 'Bo Lind', page: 'Bo Lind' })
    expect(other).toMatchObject([{ label: 'Bo Lind', newName: 'Bo Lind' }])
  })

  it('can be looked up, or added', async () => {
    const { library } = await open()
    expect(searchPlaces(library, 'salt').map((p) => p.detail)).toEqual([
      'Book · Ada Marsh',
      'Add as an author',
    ])
    expect(searchPlaces(library, 'ada marsh').map((p) => p.detail)).toEqual(['Author'])
  })
})

it('exports an author’s quotes with where they were found', async () => {
  const { library, person } = await open()
  await library.saveQuote(person, {
    text: 'Rivers keep time.',
    location: 'Letter (1901)',
    source: { name: 'Wikiquote', url: 'https://example.org/a' },
  })
  expect(toMarkdown(library.savedQuotes(), () => ['Ada Marsh'])).toBe(
    '# Quotes from Urdr\n\n## Ada Marsh\n\n> Rivers keep time.\n> — Letter (1901) · [Wikiquote](https://example.org/a)\n',
  )
})
