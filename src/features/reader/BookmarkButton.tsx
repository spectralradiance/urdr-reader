import { useLiveQuery } from 'dexie-react-hooks'
import { Bookmark } from 'lucide-react'
import { useEffect, useEffectEvent } from 'react'
import { db, type ReadingPosition } from '../../db/db.ts'
import { isAtBookmark, removeBookmark, setBookmark } from './place.ts'

/** Puts the book's bookmark at this page, or takes it out when this is where it is. Also `b`. */
export function BookmarkButton({ here }: { here: ReadingPosition | null }) {
  const bookmark = useLiveQuery(
    () => (here ? db.bookmarks.get(here.bookId) : undefined),
    [here?.bookId],
  )
  const marked = here !== null && isAtBookmark(bookmark, here)
  const toggle = () => {
    if (here) void (marked ? removeBookmark(here.bookId) : setBookmark(here))
  }
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'b' || e.ctrlKey || e.altKey || e.metaKey) return
    if (
      e.target instanceof Element &&
      e.target.closest('input, select, textarea, [contenteditable]')
    )
      return
    toggle()
    e.preventDefault()
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])
  const label = marked
    ? 'Remove the bookmark (b)'
    : bookmark
      ? 'Move the bookmark here (b)'
      : 'Bookmark this page (b)'
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={!here}
      className={`grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-40 ${marked ? 'text-accent' : ''}`}
      aria-label={label}
      aria-pressed={marked}
      title={label}
    >
      <Bookmark className="size-5" fill={marked ? 'currentColor' : 'none'} aria-hidden />
    </button>
  )
}
