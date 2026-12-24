import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { Library } from '../library/library.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { parseCsv } from './csv.ts'
import { goodreadsRecords, isGoodreads, splitSeries, toGoodreadsCsv } from './goodreads.ts'

const HEAD =
  'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies'
const FILE = `${HEAD}
15241,"The Two Towers (The Lord of the Rings, #2)",J.R.R. Tolkien,"Tolkien, J.R.R.",,"=""0618346260""","=""9780618346264""",5,4.48,HMCo,Paperback,322,2003,1954,2024/03/09,2023/12/30,"fantasy, re-read","fantasy (#1)",read,"Great.<br/>Ents &amp; <b>all</b>",,mine,2,1
9,Rooted: Life at the Crossroads of Science,Lyanda  Lynn Haupt,"Haupt, Lyanda",,"=""""","=""""",0,4.2,X,Hardcover,,2021,2021,,2024/01/02,to-read,to-read (#4),to-read,,,,0,0
10,Ulysses,James Joyce,"Joyce, James",Some Editor,"=""""","=""""",1,3.7,X,Paperback,783,1990,1922,,2024/01/02,did-not-finish,,did-not-finish,,,,0,0
`

async function library() {
  let n = 0
  return Library.open(new MemoryFileStore(), await initSqlJs(), { newId: () => `id-${++n}` })
}

describe('a Goodreads export', () => {
  const table = parseCsv(FILE)

  it('is recognized', () => {
    expect(isGoodreads(table)).toBe(true)
    expect(isGoodreads(parseCsv('Title,Author\nA,B'))).toBe(false)
  })

  it('becomes records', () => {
    const [towers, rooted, ulysses] = goodreadsRecords(table).records
    expect(towers).toMatchObject({
      title: 'The Two Towers',
      series: { name: 'The Lord of the Rings', number: '2' },
      status: 'done',
      rating: 5,
      pages: 322,
      year: 1954,
      review: 'Great.\nEnts & all',
      notes: 'mine',
      reads: [{ finished: '2024-03-09' }],
      ownership: 'owned',
      tags: ['fantasy', 're read'],
      externalIds: { goodreads: '15241', isbn: '9780618346264' },
      addedAt: '2023-12-30T12:00:00.000Z',
    })
    expect(rooted).toMatchObject({ status: 'todo', tags: [], externalIds: { goodreads: '9' } })
    expect(rooted!.rating).toBeUndefined()
    expect(rooted!.credits).toEqual([{ name: 'Lyanda Lynn Haupt', role: 'author' }])
    expect(ulysses).toMatchObject({ status: 'stopped', tags: [] })
  })

  it('fills in a book already there, subtitle or not, without overwriting', async () => {
    const lib = await library()
    const id = await lib.addManual({ type: 'book', title: 'Rooted', people: ['Lyanda Lynn Haupt'] })
    await lib.update(id, { status: 'done', rating: 4 })
    const both = { add: true, fill: true }
    const { records } = goodreadsRecords(table)
    expect(await lib.importMany(records, [], undefined, both)).toEqual({
      added: 2,
      filled: ['Rooted'],
      skipped: [],
    })
    expect(lib.getItem(id)).toMatchObject({ title: 'Rooted', status: 'done', rating: 4 })
    expect(await lib.importMany(records, [], undefined, both)).toMatchObject({
      added: 0,
      filled: [],
    })
  })

  it('keeps books apart that only share the start of a title', async () => {
    const lib = await library()
    const row = (title: string, year: number) => ({
      type: 'book' as const,
      title,
      year,
      credits: [{ name: 'Yuval Noah Harari', role: 'author' as const }],
      status: 'none' as const,
      tags: [],
      fields: {},
    })
    const both = { add: true, fill: true }
    const [plain, graphic] = [row('Sapiens', 2011), row('Sapiens: A Graphic History', 2020)]
    expect((await lib.importMany([plain, graphic], [], undefined, both)).added).toBe(2)
    const other = await library()
    await other.importMany([plain])
    expect((await other.importMany([graphic], [], undefined, both)).added).toBe(1)
  })

  it('goes back out in a form that reads back the same', async () => {
    const lib = await library()
    const { records } = goodreadsRecords(table)
    await lib.importMany(records)
    const csv = toGoodreadsCsv(lib.allItems(), (i) => lib.creditsOf(i))
    const again = parseCsv(csv)
    again.headings.push('Book Id')
    const back = goodreadsRecords(again).records.find((r) => r.title === 'The Two Towers')!
    const { title, series, rating, reads, review, status } = records[0]!
    expect(back).toMatchObject({ title, series, rating, reads, review, status })
  })

  it('keeps ordinary brackets in titles', () => {
    expect(splitSeries('Emma (Annotated)')).toEqual({ title: 'Emma (Annotated)' })
  })
})
