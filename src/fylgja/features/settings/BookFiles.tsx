import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { isLocalBook } from '../../../books/local.ts'
import { db } from '../../../db/db.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { inDesktopApp, showBooksFolder } from '../../storage/folderFileStore.ts'
import { useBookSync, useBookSyncState, useSyncState } from '../../sync/SyncContext.tsx'

const DOING = {
  filing: 'Copying into your ebooks folder',
  sending: 'Sending to your repository',
  getting: 'Getting',
  waiting: 'GitHub asked Urdr to slow down; it carries on by itself in a few minutes',
}

/** Where the ebooks themselves are: on this device, in one folder, in the repository. */
export function BookFiles() {
  const books = useBookSync()
  const state = useBookSyncState()
  const { repo } = useSyncState()
  const library = useLibrary()
  useLibraryVersion()
  const here = useLiveQuery(() => db.localBooks.toCollection().primaryKeys(), [])
  const [error, setError] = useState<string | null>(null)
  if (!here) return null

  const desktop = inDesktopApp()
  const wanted = [...library.readable().keys()].filter(isLocalBook)
  const local = new Set(here)
  const count = (n: number) => n.toLocaleString()
  const failed = [...state.failed]
  const carried = !repo || repo.host === undefined || repo.host === 'github'

  return (
    <section id="ebooks" className="mt-10 text-sm">
      <h2 className="text-base font-medium">Your ebooks</h2>
      <p className="mt-1 text-[var(--muted)]">
        {desktop &&
          'Every EPUB, PDF and text file you add is copied into one folder, and files you put in that folder are added to Urdr. '}
        {!carried
          ? 'Ebooks sync through GitHub only for now, so yours stay on this device.'
          : repo
            ? 'They sync through your repository, so each device can have them all. Deleting a book from one device leaves it on the others.'
            : 'Connect a GitHub repository above and they sync to your other devices.'}
      </p>
      <p className="mt-3">
        {count(wanted.filter((id) => local.has(id)).length)} of {count(wanted.length)} on this
        device
        {state.stored.size > 0 &&
          `, ${count(wanted.filter((id) => state.stored.has(id)).length)} in your repository`}
        .
      </p>
      <p aria-live="polite" className="mt-1 text-[var(--muted)]">
        {state.state === 'error' && (
          <span className="text-[var(--fg)]">Stopped: {state.message}</span>
        )}
        {state.state === 'waiting' && `${DOING.waiting}.`}
        {(state.state === 'filing' || state.state === 'sending' || state.state === 'getting') &&
          `${DOING[state.state]}: ${count(state.done + 1)} of ${count(state.total)}, ${state.title ?? ''}`}
      </p>
      {repo && carried && (
        <label className="mt-3 flex items-center gap-2">
          <input
            type="checkbox"
            checked={state.auto}
            onChange={(e) => books.setAuto(e.target.checked)}
          />
          Keep every ebook on this device
        </label>
      )}
      {repo && carried && !state.auto && (
        <p className="mt-1 text-[var(--muted)]">Get the ones you want from their own pages.</p>
      )}
      {failed.length > 0 && (
        <details className="mt-3">
          <summary>{count(failed.length)} couldn’t be fetched</summary>
          <ul className="mt-1 list-disc pl-5 text-[var(--muted)]">
            {failed.map(([id, why]) => (
              <li key={id}>
                {library.readable().get(id)?.title ?? id}: {why}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {desktop && (
          <button
            type="button"
            onClick={() =>
              showBooksFolder().then(
                () => setError(null),
                (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
              )
            }
            className="rounded-md border border-[var(--border)] px-4 py-2 hover:border-[var(--accent)]"
          >
            Show ebooks folder
          </button>
        )}
        {(state.state === 'error' || failed.length > 0) && (
          <button
            type="button"
            onClick={() => books.retry()}
            className="rounded-md border border-[var(--border)] px-4 py-2 hover:border-[var(--accent)]"
          >
            Try again
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2">
          {error}
        </p>
      )}
    </section>
  )
}
