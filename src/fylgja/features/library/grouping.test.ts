import { expect, it } from 'vitest'
import type { Library } from '../../library/library.ts'
import type { ItemRow } from '../../library/sqlIndex.ts'
import { BUILT_IN, groupItems } from './grouping.ts'

it('puts a book under each of its categories, and the rest apart', () => {
  const row = (id: string, tags: string[]) => ({ id, tags }) as ItemRow
  const shelves = groupItems(
    [row('a', ['Two', 'one']), row('b', ['Two', 'Gone']), row('c', ['Gone']), row('d', [])],
    ['One', 'Two', 'Three'],
    (i) => i.tags,
  )
  expect(shelves.map((s) => [s.name, s.items.map((i) => i.id)])).toEqual([
    ['One', ['a']],
    ['Two', ['a', 'b']],
    ['Three', []],
    [null, ['c', 'd']],
  ])
})

it('lays books out by where the copy is, with the ones there is no copy of apart', () => {
  const places: Record<string, string[]> = { a: ['Kobo', 'Print: Stack'], b: ['Kobo sample'] }
  const library = {
    getItem: (id: string) => ({
      type: 'book',
      tags: [],
      externalIds: {},
      fields: { where: places[id] },
    }),
  } as unknown as Library
  const byCopy = BUILT_IN.find((g) => g.id === 'copy')!
  const rows = ['a', 'b'].map((id) => ({ id }) as ItemRow)
  const shelves = groupItems(rows, byCopy.headings, byCopy.of(library))
  expect(
    shelves.filter((s) => s.items.length).map((s) => [s.name, s.items.map((i) => i.id)]),
  ).toEqual([
    ['Physical', ['a']],
    ['Kobo', ['a']],
    [null, ['b']],
  ])
  expect(byCopy.rest).toBe('No copy at all')
})
