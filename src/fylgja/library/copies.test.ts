import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { copiesOf, copyFilters, copyFiltersOf } from './copies.ts'
import { Library } from './library.ts'

const book = (places: string[], urdr?: string, tags: string[] = []) => ({
  type: 'book' as const,
  tags,
  fields: { where: places },
  externalIds: { urdr },
})
const kinds = (...args: Parameters<typeof book>) => copiesOf(book(...args)).map((c) => c.kind)

describe('which copies a book has', () => {
  it('reads them from the places it’s in', () => {
    expect(copiesOf(book(['Kobo', 'Print: Poetry shelf', 'Google Play main account']))).toEqual([
      { kind: 'physical', places: ['Print: Poetry shelf'] },
      { kind: 'google-play', places: ['Google Play main account'] },
      { kind: 'kobo', places: ['Kobo'] },
    ])
    expect(kinds([], undefined, ['Kobo'])).toEqual(['kobo'])
  })

  it('leaves out samples, and categories that only mention a kind of copy', () => {
    expect(kinds(['Kobo sample', 'Google Play main account sample'])).toEqual([])
    expect(kinds(['Need local copy', 'Need digital copy', 'Printing', 'Print culture'])).toEqual([])
  })

  it('counts the user’s own file in the reader, but not a hosted book', () => {
    expect(kinds([], 'epub-0123456789abcdef')).toEqual(['local'])
    expect(kinds([], 'pg1727')).toEqual([])
  })

  it('shows a file from Drive as local once it’s in Urdr', () => {
    expect(kinds(['Drive: ebooks'])).toEqual(['drive'])
    expect(kinds(['Drive: ebooks'], 'pdf-0123456789abcdef')).toEqual(['local'])
  })

  it('comes under digital once, however many digital copies there are', () => {
    expect(copyFilters(copiesOf(book(['Kobo', 'Print: Stack'], 'epub-1')))).toEqual([
      'digital',
      'physical',
      'kobo',
      'local',
    ])
    expect(copyFilters(copiesOf(book(['Print: Stack'])))).toEqual(['physical'])
  })
})

describe('which books want a copy', () => {
  const filters = (ownership: 'owned' | 'wishlist' | undefined, ...args: Parameters<typeof book>) =>
    copyFiltersOf({ ...book(...args), ownership })

  it('tells one kept elsewhere from one there is no copy of', () => {
    expect(filters('owned', ['Kobo', 'Print: Stack'])).toEqual([
      'have',
      'digital',
      'physical',
      'kobo',
      'need-local',
      'elsewhere',
    ])
    expect(filters('owned', ['Print: Stack'])).toEqual([
      'have',
      'physical',
      'need-local',
      'paper-only',
    ])
    expect(filters('wishlist', ['Kobo sample'])).toEqual(['none', 'need-local'])
  })

  it('wants nothing for a book with a file, whatever its ownership says', () => {
    expect(filters('wishlist', [], 'epub-0123456789abcdef')).toEqual(['have', 'digital', 'local'])
  })

  it('believes a book is owned when nothing says what the copy is', () => {
    expect(filters('owned', [])).toEqual(['have', 'need-local'])
  })

  it('leaves out everything but books', () => {
    expect(copyFiltersOf({ ...book([]), type: 'album', ownership: 'owned' })).toEqual([])
  })
})

it('filters the library by copy, and keeps up when a book’s places change', async () => {
  const library = await Library.open(new MemoryFileStore(), await initSqlJs())
  const field = await library.addField({ name: 'Where it is', options: ['Kobo', 'Print: Shelf'] })
  const add = (title: string) => library.addManual({ type: 'book', title, people: [] })
  const [dune, solaris] = [await add('Dune'), await add('Solaris')]
  await library.update(dune, { fields: { [field.id]: ['Kobo'] } })
  await library.update(solaris, { fields: { [field.id]: ['Print: Shelf'] } })
  const ids = (copy: 'physical' | 'digital' | 'kobo') => library.query({ copy }).map((i) => i.id)
  expect([ids('physical'), ids('digital'), ids('kobo')]).toEqual([[solaris], [dune], [dune]])

  await library.update(dune, { fields: { [field.id]: ['Print: Shelf'] } })
  expect(ids('digital')).toEqual([])
  expect(ids('physical').toSorted()).toEqual([dune, solaris].toSorted())
  await library.remove(solaris)
  expect(ids('physical')).toEqual([dune])

  const want = await add('Stoner')
  expect(library.query({ copy: 'none' }).map((i) => i.id)).toEqual([want])
  await library.update(want, { ownership: 'owned' })
  expect(library.query({ copy: 'none' })).toEqual([])
  expect(library.query({ copy: 'need-local', sort: 'title' }).map((i) => i.id)).toEqual([
    dune,
    want,
  ])
})
