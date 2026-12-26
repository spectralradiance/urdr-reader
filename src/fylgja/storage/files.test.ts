import { describe, expect, it } from 'vitest'
import type { Item } from '../model/types.ts'
import { parseItem, parsePerson, toFileText } from './files.ts'

const item: Item = {
  v: 1,
  id: 'a1',
  type: 'book',
  title: 'Dune',
  year: 1965,
  status: 'done',
  rating: 5,
  notes: 'Reread every few years.',
  externalIds: { openLibrary: 'OL893414W' },
  credits: [{ personId: 'p1', role: 'author' }],
  tags: ['sci-fi'],
  editedFields: ['title'],
  createdAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
}

describe('item files', () => {
  it('round-trips through the file format', () => {
    const text = toFileText(item)
    expect(text.endsWith('}\n')).toBe(true)
    expect(parseItem(text)).toEqual(item)
  })

  it('fills in optional lists left out of a hand-written file', () => {
    const minimal = {
      v: 1,
      id: 'a2',
      type: 'movie',
      title: 'Alien',
      status: 'todo',
      createdAt: 'x',
      updatedAt: 'x',
    }
    expect(parseItem(JSON.stringify(minimal))).toMatchObject({
      externalIds: {},
      credits: [],
      tags: [],
      editedFields: [],
    })
  })

  it.each([
    [{ ...item, v: 2 }, /format version 2/],
    [{ ...item, type: 'podcast' }, /"type" must be one of/],
    [{ ...item, rating: 7 }, /"rating" must be 1 to 5/],
    [{ ...item, title: '' }, /"title"/],
    [{ ...item, tags: 'sci-fi' }, /"tags" must be a list/],
    [{ ...item, editedFields: ['status'] }, /"editedFields"/],
    [{ ...item, credits: [{ personId: 'p1', role: 'chef' }] }, /"role"/],
  ])('rejects a bad file (%#)', (bad, message) => {
    expect(() => parseItem(JSON.stringify(bad))).toThrow(message)
  })

  it('takes the old mark on albums and musicians as a like, but leaves a book’s category', () => {
    const tags = ['Inspiration', 'Loud']
    const album = parseItem(JSON.stringify({ ...item, type: 'album', tags }))
    expect([album.best, album.tags]).toEqual([true, ['Loud']])
    // Taken back, it stays taken back.
    expect(parseItem(toFileText({ ...album, best: undefined })).best).toBeUndefined()
    const book = parseItem(JSON.stringify({ ...item, tags }))
    expect([book.best, book.tags]).toEqual([undefined, tags])

    const p = { v: 1, id: 'p1', name: 'A Band', externalIds: {}, categories: ['Inspiration'] }
    const person = parsePerson(JSON.stringify(p))
    expect([person.best, person.categories]).toEqual([true, undefined])
  })

  it('reads a person', () => {
    const p = { v: 1, id: 'p1', name: 'Frank Herbert', externalIds: { openLibrary: 'OL79034A' } }
    expect(parsePerson(JSON.stringify(p))).toEqual(p)
  })
})
