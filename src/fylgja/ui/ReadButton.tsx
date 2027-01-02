import { useLiveQuery } from 'dexie-react-hooks'
import { Download, LoaderCircle, Play } from 'lucide-react'
import { Link } from 'react-router'
import { isLocalBook } from '../../books/local.ts'
import { db } from '../../db/db.ts'
import { OPEN } from './controls.tsx'
import { useBookSync, useBookSyncState } from '../sync/SyncContext.tsx'

/**
 * Opens a book in the reader, or fetches its file from where it's synced, or says it's missing.
 * `plain` is a word, to sit among other things to read.
 */
export function ReadButton({
  readerId,
  begun,
  plain = false,
}: {
  readerId: string
  begun: boolean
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
    return (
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
      <Link to="/add" title="Its file isn’t on this device" className={OPEN}>
        Add file
      </Link>
    )
  const label = begun ? 'Continue' : 'Read'
  if (!here)
    return (
      <span className="text-xs text-[var(--muted)]">
        Its file isn’t on this device.{' '}
        <Link to="/add" className="underline">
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
