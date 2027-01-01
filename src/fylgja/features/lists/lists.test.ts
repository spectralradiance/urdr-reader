import { describe, expect, it } from 'vitest'
import type { Item, Reading, ReadingList } from '../../model/types.ts'
import { booksOwned, inOrder, listed, moveEntry, putIn, shift, webAddress } from './lists.ts'

const list: ReadingList = {
  v: 1,
  id: 'l',
  title: 'L',
  sections: [
    { id: 's', name: 'S' },
    { id: 't', name: 'T' },
  ],
  // As an addition to the first section leaves them: the file's order isn't the reading order.
  entries: [
    { id: 'c', section: 't', title: 'C' },
    { id: 'a', section: 's', title: 'A' },
    { id: 'b', section: 's', title: 'B' },
  ],
  createdAt: '1',
  updatedAt: '1',
}
const ids = (entries: { id: string; section?: string }[]) =>
  entries.map((e) => `${e.section ?? '-'}${e.id}`).join(' ')

describe('a reading list’s order', () => {
  it('goes section by section', () => {
    expect(ids(inOrder(list))).toBe('sa sb tc')
  })

  it('moves an entry, and on into the section beside it', () => {
    expect(ids(moveEntry(list, 'a', 1))).toBe('sb sa tc')
    expect(ids(moveEntry(list, 'b', 1))).toBe('sa tb tc')
    expect(ids(moveEntry(list, 'c', -1))).toBe('sa sb sc')
    expect(ids(moveEntry(list, 'a', -1))).toBe('-a sb tc')
    expect(ids(moveEntry(list, 'c', 1))).toBe('sa sb tc')
    expect(list.entries[0]).toEqual({ id: 'c', section: 't', title: 'C' })
  })

  it('puts an entry at the end of another section, and swaps sections', () => {
    expect(ids(inOrder({ ...list, entries: putIn(list, 'a', 't') }))).toBe('sb tc ta')
    expect(putIn(list, 'a', 's')).toBe(list.entries)
    expect(shift(list.sections, 't', -1).map((s) => s.id)).toEqual(['t', 's'])
    expect(shift(list.sections, 't', 1)).toBe(list.sections)
  })

  it('takes a finished book as read, and keeps the title of one that’s gone', () => {
    const book = { id: 'i', title: 'New title', status: 'done' } as Item
    const entry = { id: 'e', itemId: 'i', title: 'Old title' }
    expect(
      listed(
        entry,
        () => book,
        () => undefined,
      ),
    ).toMatchObject({
      title: 'New title',
      read: true,
    })
    expect(
      listed(
        entry,
        () => undefined,
        () => undefined,
      ),
    ).toMatchObject({
      title: 'Old title',
      read: false,
    })
  })
})

it('opens only links to websites', () => {
  expect(webAddress('https://example.org/essay')).toBe('https://example.org/essay')
  for (const link of [undefined, '', 'example.org', 'https://', 'javascript:alert(1)'])
    expect(webAddress(link)).toBeUndefined()
})

it('counts the books on a list that the user has, each once', () => {
  const item = (id: string, more: Partial<Item> = {}) => ({
    item: { id, type: 'book', tags: [], externalIds: {}, ...more } as unknown as Item,
  })
  const reading = (id: string, more: Partial<Reading>) => ({ reading: { id, ...more } as Reading })
  const owned = item('a', { ownership: 'owned' })
  expect(
    booksOwned([
      owned,
      owned,
      item('b', { externalIds: { urdr: 'epub-0123456789abcdef' } }),
      item('c', { ownership: 'wishlist' }),
      item('d', { type: 'album', ownership: 'owned' }),
      reading('e', { kind: 'Book', file: 'E.pdf' }),
      reading('f', { kind: 'Book' }),
      reading('g', { kind: 'Essay', file: 'G.pdf' }),
      {},
    ]),
  ).toEqual({ books: 5, owned: 3 })
})
