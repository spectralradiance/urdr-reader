import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useEffectEvent, useRef } from 'react'
import { db, type Bookmark, type ReadingPosition } from '../../db/db.ts'
import type { Anchor } from './position.ts'

/** As far through a book as counts as the end. */
export const FINISHED = 0.99

/** Reading this long puts a bookmark in a book that has none: a look inside isn't reading it. */
export const BEGIN_MS = 3 * 60_000
/** Reading this long moves the one that's there, so that looking something up leaves it alone. */
export const MOVE_MS = 60_000
/** The most one page counts for, as the book may have been left open at it. */
const PAGE_MS = 2 * 60_000

/** An open book: how long it has been read since it was opened, or the bookmark set by hand. */
type Sitting = { read: number; last: number; marked: boolean; removed: boolean }
const sittings = new Map<string, Sitting>()

/** Begins to count how long a book is read. `marked` is whether it has a bookmark. */
export function openBook(bookId: string, marked: boolean, now = Date.now()) {
  sittings.set(bookId, { read: 0, last: now, marked, removed: false })
}

/** When this window last moved each book's bookmark, to tell its own moves from a sync's. */
const savedHere = new Map<string, number>()

function putBookmark(bookmark: Bookmark) {
  savedHere.set(bookmark.bookId, bookmark.updatedAt)
  return db.bookmarks.put(bookmark)
}

/**
 * Saves the page the reader is at, and once they've read for a while, moves the bookmark there. Only
 * for a move they made: the latest bookmark wins everywhere.
 */
export async function savePlace(position: ReadingPosition) {
  const { bookId, updatedAt } = position
  // Both are asked for at once, as the window may be closing.
  const saves: Promise<unknown>[] = [db.positions.put(position)]
  const sitting = sittings.get(bookId)
  if (sitting) {
    sitting.read += Math.min(Math.max(0, updatedAt - sitting.last), PAGE_MS)
    sitting.last = updatedAt
    if (!sitting.removed && sitting.read >= (sitting.marked ? MOVE_MS : BEGIN_MS)) {
      sitting.marked = true
      saves.push(putBookmark(position))
    }
  }
  await Promise.all(saves)
}

/** Puts the bookmark here because the user said so. It stays until they've read on for a while. */
export async function setBookmark(position: ReadingPosition, now = Date.now()) {
  openBook(position.bookId, true, now)
  await putBookmark({ ...position, updatedAt: now, byHand: true })
}

/** Takes the bookmark out. Reading on in this sitting doesn't put it back. */
export async function removeBookmark(bookId: string) {
  const sitting = sittings.get(bookId)
  if (sitting) Object.assign(sitting, { marked: false, removed: true })
  await db.bookmarks.delete(bookId)
}

/** Whether a bookmark came from another device, or another window, since `seen`. */
export const isFromElsewhere = (place: ReadingPosition | undefined, seen: number) =>
  place !== undefined && place.updatedAt > Math.max(seen, savedHere.get(place.bookId) ?? 0)

/**
 * Calls `onPlace` when an open book was read further somewhere else, so that the next page turned
 * here goes on from there instead of overwriting it.
 */
export function usePlaceFromElsewhere(
  bookId: string,
  opened: ReadingPosition | null,
  onPlace: (place: ReadingPosition) => void,
) {
  const place = useLiveQuery(() => db.bookmarks.get(bookId), [bookId])
  const seen = useRef(opened?.updatedAt ?? 0)
  const arrived = useEffectEvent(onPlace)
  useEffect(() => {
    if (!place || !isFromElsewhere(place, seen.current)) return
    seen.current = place.updatedAt
    arrived(place)
  }, [place])
}

/** Where the text rests after being laid out, which nobody scrolled to. */
export type Rest = Anchor & { atEnd: boolean }

/** Whether scrolling only settled the text: it is still, to within a line or so, where it rested. */
export const isAtRest = (rest: Rest | null, now: Rest) =>
  rest !== null &&
  rest.block === now.block &&
  Math.abs(rest.offset - now.offset) < 40 &&
  (rest.atEnd || !now.atEnd)

/** Whether this is where the bookmark is, to within a line or so. */
export const isAtBookmark = (bookmark: Bookmark | undefined, here: ReadingPosition) =>
  bookmark !== undefined &&
  bookmark.chapterIndex === here.chapterIndex &&
  bookmark.block === here.block &&
  Math.abs(bookmark.offset - here.offset) < 40
