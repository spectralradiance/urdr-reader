import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useEffectEvent, useRef } from 'react'
import { db, type ReadingPosition } from '../../db/db.ts'
import type { Anchor } from './position.ts'

/** As far through a book as counts as the end. */
export const FINISHED = 0.99

/** When this window last saved each book's place, to tell its own saves from a sync's. */
const savedHere = new Map<string, number>()

/** Saves where the reader has got to. Only for a move they made: the latest place wins everywhere. */
export function savePlace(position: ReadingPosition) {
  savedHere.set(position.bookId, position.updatedAt)
  return db.positions.put(position)
}

/** Whether a place came from another device, or another window, since `seen`. */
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
  const place = useLiveQuery(() => db.positions.get(bookId), [bookId])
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
