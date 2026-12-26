import { expect, it } from 'vitest'
import type { ItemRow } from '../../library/sqlIndex.ts'
import { groupItems } from './grouping.ts'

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
