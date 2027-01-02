import { describe, expect, it } from 'vitest'
import type { ReadingPosition, ShelfBook } from '../../db/db.ts'
import { arrangeShelf } from './localBooks.ts'

const book = (bookId: string, title: string, authors: string[], addedAt: number): ShelfBook => ({
  bookId,
  title,
  authors,
  addedAt,
})
const shelf = [
  book('pg1', 'The Odyssey', ['Homer'], 1),
  book('pg2', 'Beowulf', [], 2),
  book('epub-a', 'An Iliad', ['Homer'], 3),
  book('pg3', 'Metamorphoses', ['Ovid'], 4),
]
const at = (bookId: string, percent: number, updatedAt: number): [string, ReadingPosition] => [
  bookId,
  { bookId, chapterIndex: 0, block: 0, offset: 0, percent, updatedAt },
]
const progress = new Map([at('pg1', 0.3, 10), at('pg3', 1, 20)])
const ids = (filter = 'all', sort = 'recent', query = '') =>
  arrangeShelf(shelf, progress, { filter, sort, query } as Parameters<typeof arrangeShelf>[2]).map(
    (b) => b.bookId,
  )

describe('arrangeShelf', () => {
  it('sorts by last read, then the rest by when they were added', () => {
    expect(ids()).toEqual(['pg3', 'pg1', 'epub-a', 'pg2'])
    const added = [...shelf, book('epub-new', 'Just added', [], 500)]
    const sorted = arrangeShelf(added, progress, { filter: 'all', sort: 'recent', query: '' })
    expect(sorted.map((b) => b.bookId)).toEqual(['pg3', 'pg1', 'epub-new', 'epub-a', 'pg2'])
  })

  it('sorts titles without leading articles, and authors with unknowns last', () => {
    expect(ids('all', 'title')).toEqual(['pg2', 'epub-a', 'pg3', 'pg1'])
    expect(ids('all', 'author')).toEqual(['epub-a', 'pg1', 'pg3', 'pg2'])
  })

  it('filters by reading state and source', () => {
    expect(ids('reading')).toEqual(['pg1'])
    expect(ids('finished')).toEqual(['pg3'])
    expect(ids('unread', 'added')).toEqual(['epub-a', 'pg2'])
    expect(ids('imported')).toEqual(['epub-a'])
  })

  it('searches titles and authors', () => {
    expect(ids('all', 'title', 'homer')).toEqual(['epub-a', 'pg1'])
    expect(ids('all', 'title', 'beo')).toEqual(['pg2'])
  })
})
