import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../db/db.ts'
import {
  BEGIN_MS,
  isAtRest,
  isFromElsewhere,
  MOVE_MS,
  openBook,
  removeBookmark,
  savePlace,
  setBookmark,
} from './place.ts'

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
    await setBookmark(place(0, 'pg2'), 200)
    expect(await db.bookmarks.get('pg2')).toMatchObject(place(200, 'pg2'))
    expect(isFromElsewhere(place(200, 'pg2'), 100)).toBe(false)
    expect(isFromElsewhere(place(150, 'pg2'), 100)).toBe(false)
    expect(isFromElsewhere(place(300, 'pg2'), 100)).toBe(true)
  })
})

describe('the bookmark', () => {
  const minute = 60_000
  const bookmark = () => db.bookmarks.get('pg1')
  beforeEach(() => db.bookmarks.clear())

  it('goes in by itself only once the book has been read for a while', async () => {
    openBook('pg1', false, 0)
    await savePlace(place(minute))
    expect(await db.positions.get('pg1')).toEqual(place(minute))
    expect(await bookmark()).toBeUndefined()
    await savePlace(place(BEGIN_MS))
    expect(await bookmark()).toEqual(place(BEGIN_MS))
    // And goes along from then on.
    await savePlace(place(BEGIN_MS + 1))
    expect(await bookmark()).toEqual(place(BEGIN_MS + 1))
  })

  it('doesn’t count a book left open, or several short looks', async () => {
    openBook('pg1', false, 0)
    await savePlace(place(600 * minute))
    openBook('pg1', false, 700 * minute)
    await savePlace(place(702 * minute))
    expect(await bookmark()).toBeUndefined()
  })

  it('stays where it was put until the reader has read on', async () => {
    openBook('pg1', false, 0)
    await setBookmark(place(0), 1000)
    await savePlace({ ...place(2000), block: 9 })
    expect(await bookmark()).toMatchObject({ block: 3, updatedAt: 1000, byHand: true })
    await savePlace({ ...place(1000 + MOVE_MS), block: 9 })
    expect(await bookmark()).toMatchObject({ block: 9 })
  })

  it('isn’t put back in the sitting it was taken out', async () => {
    openBook('pg1', true, 0)
    await setBookmark(place(0), 0)
    await removeBookmark('pg1')
    for (let n = 1; n < 9; n++) await savePlace(place(n * minute))
    expect(await bookmark()).toBeUndefined()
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
