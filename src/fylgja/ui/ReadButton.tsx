import { useLiveQuery } from 'dexie-react-hooks'
import { Download, FileX, LoaderCircle, Play } from 'lucide-react'
import { Link } from 'react-router'
import { isLocalBook } from '../../books/local.ts'
import { db } from '../../db/db.ts'
import { OPEN } from './controls.tsx'
import { useBookSync, useBookSyncState } from '../sync/SyncContext.tsx'

/** A round icon button, for a row of them on a card. */
export const ICON_BUTTON = 'grid size-9 shrink-0 place-items-center rounded-full'

/**
 * Opens a book in the reader, or fetches its file from the user's repository, or says it's missing. With `iconFor`,
 * the book's title, it's only an icon; `plain` is a word, to sit among other things to read.
 */
export function ReadButton({
  readerId,
  begun,
  iconFor,
  plain = false,
}: {
  readerId: string
  begun: boolean
  iconFor?: string
  plain?: boolean
}) {
  const here = useLiveQuery(
    async () => !isLocalBook(readerId) || Boolean(await db.localBooks.get(readerId)),
    [readerId],
  )
  const books = useBookSync()
  const { stored, asked, failed } = useBookSyncState()
  if (here === undefined) return null
  if (!here && stored.has(readerId)) {
    const coming = asked.has(readerId) && !failed.has(readerId)
    const Icon = coming ? LoaderCircle : Download
    const spin = coming ? 'animate-spin' : ''
    if (plain)
      return (
        <button
          type="button"
          onClick={() => books.get(readerId)}
          disabled={coming}
          title={failed.get(readerId) ?? 'Get it on this device'}
          className={OPEN}
        >
          {coming ? 'Getting it…' : 'Get'}
        </button>
      )
    return iconFor ? (
      <button
        type="button"
        onClick={() => books.get(readerId)}
        disabled={coming}
        aria-label={coming ? `Getting ${iconFor}` : `Get ${iconFor} on this device`}
        title={coming ? 'Getting it…' : 'Get it on this device'}
        className={`${ICON_BUTTON} border border-[var(--border)] text-[var(--muted)] hover:border-[var(--accent)]`}
      >
        <Icon aria-hidden size={16} className={spin} />
      </button>
    ) : (
      <span className="inline-flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          onClick={() => books.get(readerId)}
          disabled={coming}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 font-medium text-[var(--accent-fg)] disabled:opacity-60"
        >
          <Icon aria-hidden size={14} className={spin} />
          {coming ? 'Getting it…' : 'Get it on this device'}
        </button>
        {failed.has(readerId) && <span role="alert">{failed.get(readerId)}</span>}
      </span>
    )
  }
  if (plain)
    return here ? (
      <Link to={`/read/${readerId}`} className={OPEN}>
        Read
      </Link>
    ) : (
      <Link to="/files" title="Its file isn’t on this device" className={OPEN}>
        Add file
      </Link>
    )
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
