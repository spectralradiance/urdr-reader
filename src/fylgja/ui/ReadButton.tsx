import { useLiveQuery } from 'dexie-react-hooks'
import { FileX, Play } from 'lucide-react'
import { Link } from 'react-router'
import { isLocalBook } from '../../books/local.ts'
import { db } from '../../db/db.ts'

/** A round icon button, for a row of them on a card. */
export const ICON_BUTTON = 'grid size-9 shrink-0 place-items-center rounded-full'

/**
 * Opens a book in the reader, or says where its file is if that's another device. With `iconFor`,
 * the book's title, it's only an icon.
 */
export function ReadButton({
  readerId,
  begun,
  iconFor,
}: {
  readerId: string
  begun: boolean
  iconFor?: string
}) {
  const here = useLiveQuery(
    async () => !isLocalBook(readerId) || Boolean(await db.localBooks.get(readerId)),
    [readerId],
  )
  if (here === undefined) return null
  const label = begun ? 'Continue' : 'Read'
  if (iconFor)
    return here ? (
      <Link
        to={`/read/${readerId}`}
        aria-label={`${label} ${iconFor}`}
        title={label}
        className={`${ICON_BUTTON} bg-[var(--accent)] text-[var(--accent-fg)]`}
      >
        <Play aria-hidden size={16} />
      </Link>
    ) : (
      <Link
        to="/files"
        aria-label={`The file of ${iconFor} isn’t on this device. Add it here`}
        title="Its file isn’t on this device. Add it here"
        className={`${ICON_BUTTON} border border-[var(--border)] text-[var(--muted)] hover:border-[var(--accent)]`}
      >
        <FileX aria-hidden size={16} />
      </Link>
    )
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
      {label}
    </Link>
  )
}
