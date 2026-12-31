import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db } from '../../db/db.ts'
import { isAtRest, isFromElsewhere, savePlace } from './place.ts'

const place = (updatedAt: number, bookId = 'pg1') => ({
  bookId,
  chapterIndex: 2,
  block: 3,
  offset: 0,
  percent: 0.5,
  updatedAt,
})

describe('a place from elsewhere', () => {
  it('is one later than the book was opened at', () => {
    expect(isFromElsewhere(undefined, 0)).toBe(false)
    expect(isFromElsewhere(place(100), 100)).toBe(false)
    expect(isFromElsewhere(place(101), 100)).toBe(true)
  })

  it('is not one saved here, nor one older than that', async () => {
    await savePlace(place(200, 'pg2'))
    expect(await db.positions.get('pg2')).toEqual(place(200, 'pg2'))
    expect(isFromElsewhere(place(200, 'pg2'), 100)).toBe(false)
    expect(isFromElsewhere(place(150, 'pg2'), 100)).toBe(false)
    expect(isFromElsewhere(place(300, 'pg2'), 100)).toBe(true)
  })
})

describe('text at rest', () => {
  const rest = { block: 4, offset: 100, atEnd: false }

  it('stays so while it only settles', () => {
    expect(isAtRest(rest, { ...rest, offset: 101 })).toBe(true)
  })

  it('has moved once another line or block is at the top, or the end is reached', () => {
    expect(isAtRest(rest, { ...rest, offset: 180 })).toBe(false)
    expect(isAtRest(rest, { ...rest, block: 5 })).toBe(false)
    expect(isAtRest(rest, { ...rest, atEnd: true })).toBe(false)
    expect(isAtRest(null, rest)).toBe(false)
  })
})
