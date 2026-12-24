import { useLiveQuery } from 'dexie-react-hooks'
import { Play } from 'lucide-react'
import { Link } from 'react-router'
import { isLocalBook } from '../../books/local.ts'
import { db } from '../../db/db.ts'

/** Opens a book in the reader, or says where its file is if that's another device. */
export function ReadButton({ readerId, begun }: { readerId: string; begun: boolean }) {
  const here = useLiveQuery(
    async () => !isLocalBook(readerId) || Boolean(await db.localBooks.get(readerId)),
    [readerId],
  )
  if (here === undefined) return null
  if (!here)
    return (
      <span className="text-xs text-[var(--muted)]">
        Its file isn’t on this device.{' '}
        <Link to="/files" className="underline">
          Add it here
        </Link>
      </span>
    )
  return (
    <Link
      to={`/read/${readerId}`}
      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-[var(--accent-fg)]"
    >
      <Play aria-hidden size={14} />
      {begun ? 'Continue' : 'Read'}
    </Link>
  )
}
