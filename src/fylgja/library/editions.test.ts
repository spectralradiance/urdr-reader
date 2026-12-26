import { expect, it } from 'vitest'
import type { CatalogEntry } from '../../books/types.ts'
import { matchEditions } from './editions.ts'
import type { ItemRow } from './sqlIndex.ts'

const book = (id: string, title: string, authors: string[]) =>
  ({ id, title, authors }) as unknown as CatalogEntry
const item = (id: string, title: string, people: string[], readerId?: string) =>
  ({ id, type: 'book', title, people, readerId }) as unknown as ItemRow

it('joins editions of the same work, and only those', () => {
  const { freeFor, pageOf, othersOf } = matchEditions(
    [
      book('pg2199', 'The Iliad', ['Homer']),
      book('pg16328', 'Beowulf: An Anglo-Saxon Epic Poem', []),
      book('pg1', 'Emma', ['Austen, Jane']),
    ],
    [
      item('a', 'The Iliad', ['Homer'], 'epub-1'),
      item('b', 'The Iliad', ['Homer'], 'pg2199'),
      item('c', 'Beowulf (Heaney translation)', ['Seamus Heaney']),
      item('d', 'Emma', ['Someone Else']),
    ],
  )
  expect(pageOf.get('pg2199')?.id).toBe('b')
  expect(othersOf.get('pg2199')?.map((i) => i.id)).toEqual(['a'])
  expect([...freeFor].map(([id, b]) => [id, b.id])).toEqual([
    ['a', 'pg2199'],
    ['c', 'pg16328'],
  ])
})
