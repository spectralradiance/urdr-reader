import { describe, expect, it } from 'vitest'
import { guessColumns, parseCredits, parseCsv, toRecords } from './csv.ts'

describe('parseCsv', () => {
  it('reads quoted commas, quotes and line breaks, a BOM, and Windows line ends', () => {
    expect(
      parseCsv('\uFEFFtitle,notes\r\n"Eat, Pray","He said ""hi""\nthen left"\r\n\r\nB,'),
    ).toEqual({
      headings: ['title', 'notes'],
      rows: [
        ['Eat, Pray', 'He said "hi"\nthen left'],
        ['B', ''],
      ],
    })
  })

  it('refuses a file with an unclosed quotation mark', () => {
    expect(() => parseCsv('title\n"Dune')).toThrow(/never closed/)
  })
})

describe('parseCredits', () => {
  const read = (s: string) => parseCredits(s).map((c) => `${c.name}/${c.role}`)
  it('splits names and works out roles', () => {
    expect(read('Homer, tr. Robert Fagles')).toEqual(['Homer/author', 'Robert Fagles/translator'])
    expect(read('Tr. Lee M. Hollander')).toEqual(['Lee M. Hollander/translator'])
    expect(read('John Muir (ed. Tim Flinders)')).toEqual([
      'John Muir/author',
      'Tim Flinders/editor',
    ])
    expect(read('Elizabeth Bradfield, CMarie Fuhrman & Derek Sheffield (eds.)')).toEqual([
      'Elizabeth Bradfield/editor',
      'CMarie Fuhrman/editor',
      'Derek Sheffield/editor',
    ])
    expect(read('Gabor Maté with Daniel Maté')).toEqual(['Gabor Maté/author', 'Daniel Maté/author'])
    expect(read('Jane Smiley (intro.)')).toEqual(['Jane Smiley/contributor'])
  })
  it('leaves names that only start like a mark alone', () => {
    expect(read('Edward O. Wilson')).toEqual(['Edward O. Wilson/author'])
    expect(read('Ed Yong')).toEqual(['Ed Yong/author'])
    expect(read('Tristan Eden')).toEqual(['Tristan Eden/author'])
    expect(read('Wahinkpe Topa (Four Arrows)')).toEqual(['Wahinkpe Topa (Four Arrows)/author'])
  })
})

describe('importing a table', () => {
  const table = parseCsv(
    `title,author,published,ownership,read status,link,genre,description,Used in,Shelf
Dune,Frank Herbert,1965,yes,read,https://example.com/dune,Fiction,Sand.,UM 1; EU 2,Attic
Inferno,Dante,c. 1321,maybe,,not a link,,,,
,Nobody,,,,,,,,`,
  )

  it('matches headings and makes fields of the ones it doesn’t know', () => {
    expect(guessColumns(table).map((c) => [c.target, c.showInList])).toEqual([
      ['title', false],
      ['credits', false],
      ['year', false],
      ['ownership', false],
      ['status', false],
      ['link', false],
      ['tags', false],
      ['notes', false],
      ['field', true],
      ['field', false],
    ])
  })

  it('takes covers, and the Open Library ID from a link to it', () => {
    const t = parseCsv(
      'Title,Link,Cover\nDune,https://openlibrary.org/works/OL893415W,https://covers.openlibrary.org/b/id/1-M.jpg',
    )
    expect(toRecords(t, guessColumns(t), 'book').records[0]).toMatchObject({
      link: 'https://openlibrary.org/works/OL893415W',
      coverUrl: 'https://covers.openlibrary.org/b/id/1-M.jpg',
      externalIds: { openLibrary: 'OL893415W' },
    })
  })

  it('reads each row, and keeps values that don’t fit in the notes', () => {
    const { records, untitled } = toRecords(table, guessColumns(table), 'book')
    expect(untitled).toBe(1)
    expect(records).toEqual([
      {
        type: 'book',
        title: 'Dune',
        credits: [{ name: 'Frank Herbert', role: 'author' }],
        year: 1965,
        ownership: 'owned',
        status: 'done',
        link: 'https://example.com/dune',
        tags: ['Fiction'],
        notes: 'Sand.',
        fields: { 'Used in': ['UM 1', 'EU 2'], Shelf: ['Attic'] },
      },
      {
        type: 'book',
        title: 'Inferno',
        credits: [{ name: 'Dante', role: 'author' }],
        status: 'none',
        tags: [],
        notes: 'published: c. 1321\n\nownership: maybe\n\nlink: not a link',
        fields: {},
      },
    ])
  })
})
