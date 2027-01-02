import { useLiveQuery } from 'dexie-react-hooks'
import { useSyncExternalStore } from 'react'
import { isLocalBook } from '../../../books/local.ts'
import { db } from '../../../db/db.ts'
import { forgetComputer } from '../../storage/computer.ts'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { bookProgress, type Keep } from '../../sync/bookSync.ts'
import { useBookSync, useBookSyncState, useSyncState } from '../../sync/SyncContext.tsx'
import { isExchange } from '../../sync/exchange.ts'
import { syncLog } from '../../sync/syncLog.ts'
import { fieldClass } from '../../ui/controls.tsx'
import { timeAgo } from '../../ui/time.ts'

const count = (n: number) => n.toLocaleString()

function Bar({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={done}
      aria-valuemin={0}
      aria-valuemax={total}
      className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border)]"
    >
      <div
        className="h-full rounded-full bg-[var(--accent)] transition-[width]"
        style={{ width: `${total ? (100 * done) / total : 0}%` }}
      />
    </div>
  )
}

/** Where the library and the ebooks stand, and what is happening to them now. */
export function Status() {
  const { status, repo } = useSyncState()
  const drive = repo?.host === 'dropbox' || repo?.host === 'googledrive'
  const last = 'lastSynced' in status && status.lastSynced ? timeAgo(status.lastSynced) : null
  const files = status.state === 'syncing' ? status.files : undefined
  return (
    <dl className="grid gap-4 rounded-md border border-[var(--border)] p-4">
      <div>
        <dt className="font-medium">Library</dt>
        <dd className="text-[var(--muted)]">
          <span aria-live="polite">
            {status.state === 'syncing' &&
              (!files
                ? 'Checking for changes…'
                : files.done < files.total
                  ? `Downloading: ${count(files.done)} of ${count(files.total)} records`
                  : `Saving ${count(files.total)} records on this device…`)}
            {status.state === 'idle' && (last ? `Up to date. Checked ${last}.` : 'Not synced yet.')}
            {status.state === 'offline' &&
              `${isExchange(repo) ? 'Your computer can’t be reached. Changes are kept here and sync when it can.' : 'Offline. Changes are kept here and sync when you’re back online.'}${last ? ` Last synced ${last}.` : ''}`}
            {status.state === 'error' && (
              <span className="text-[var(--fg)]">
                Sync failed: {status.message}
                {status.needsReconnect &&
                  (isExchange(repo) ? (
                    <button
                      type="button"
                      className="ml-1 underline"
                      onClick={() => {
                        // What this device last agreed on with the computer stays, so nothing
                        // deleted since then comes back.
                        forgetComputer()
                        location.reload()
                      }}
                    >
                      Enter a new code
                    </button>
                  ) : (
                    ` Disconnect and ${drive ? 'sign in again' : 'connect again with a new token'}.`
                  ))}
              </span>
            )}
          </span>
          {files && <Bar {...files} label="Library records" />}
        </dd>
      </div>
      {!(isExchange(repo) && inDesktopApp()) && (
        <Ebooks
          carried={!repo?.host || repo.host === 'github' || isExchange(repo)}
          computer={isExchange(repo)}
        />
      )}
    </dl>
  )
}

function Ebooks({ carried, computer }: { carried: boolean; computer: boolean }) {
  const books = useBookSync()
  const state = useBookSyncState()
  const library = useLibrary()
  useLibraryVersion()
  const here = useLiveQuery(() => db.localBooks.toCollection().primaryKeys(), [])
  if (!here) return null

  const wanted = [...library.readable().keys()].filter(isLocalBook)
  const local = new Set(here)
  const mine = wanted.filter((id) => local.has(id)).length
  const stored = wanted.filter((id) => state.stored.has(id)).length
  const doing = bookProgress(state)
  const failed = [...state.failed]

  return (
    <div>
      <dt className="font-medium">Ebooks</dt>
      <dd className="text-[var(--muted)]">
        {carried ? (
          <>
            <p>
              {count(mine)} of {count(wanted.length)} on this device, {count(stored)}{' '}
              {computer ? 'on your computer' : 'in the repository'}.
            </p>
            {doing && (
              <>
                <p aria-live="polite" className="mt-1 text-[var(--fg)]">
                  {doing}
                </p>
                {state.title && <p className="truncate">{state.title}</p>}
                {state.total > 0 && <Bar done={state.done} total={state.total} label="Ebooks" />}
              </>
            )}
            {state.state === 'error' && (
              <p role="alert" className="mt-1 text-[var(--fg)]">
                Stopped: {state.message}
              </p>
            )}
            {!doing && stored < wanted.length && mine < wanted.length && (
              <p className="mt-1">
                {computer
                  ? 'The rest have no file on your computer.'
                  : `${stored === 0 ? 'None have' : 'Some haven’t'} been uploaded yet. That happens from the device that has them: open Urdr there and leave it open.`}
              </p>
            )}
            <label className="mt-3 flex flex-wrap items-center gap-2 text-[var(--fg)]">
              Download to this device
              <select
                value={state.keep}
                onChange={(e) => books.setKeep(e.target.value as Keep)}
                className={fieldClass}
              >
                <option value="all">Every ebook</option>
                <option value="reading">The ones I’m reading</option>
                <option value="chosen">Only the ones I get</option>
              </select>
            </label>
            {state.keep !== 'all' && (
              <p className="mt-1">Choose “Get” beside any other book to download it.</p>
            )}
          </>
        ) : (
          'Ebooks sync through GitHub only for now, so yours stay on this device.'
        )}
        {failed.length > 0 && (
          <p className="mt-2 text-[var(--fg)]">
            {count(failed.length)} couldn’t be downloaded; the log says why. Sync now tries again.
          </p>
        )}
      </dd>
    </div>
  )
}

function when(at: number): string {
  const d = new Date(at)
  const time = d.toLocaleTimeString(undefined, { timeStyle: 'medium' })
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`
}

/** The log: each thing sync did, as it does it. */
export function SyncActivity() {
  const entries = useSyncExternalStore(syncLog.subscribe, syncLog.getSnapshot)
  if (!entries.length) return null
  return (
    <div className="mt-4 text-sm">
      <h3 className="font-medium">Log</h3>
      <ol
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls, so keys must reach it
        tabIndex={0}
        aria-label="Sync log, newest first"
        className="mt-2 max-h-72 overflow-y-auto rounded-md border border-[var(--border)] p-3 text-xs"
      >
        {entries.map((e, i) => (
          <li key={`${e.at}-${entries.length - i}`} className="flex gap-3 py-0.5">
            <time
              dateTime={new Date(e.at).toISOString()}
              className="shrink-0 text-[var(--muted)] tabular-nums"
            >
              {when(e.at)}
            </time>
            <span className={`min-w-0 break-words ${e.problem ? 'font-medium' : ''}`}>
              {e.problem && 'Problem: '}
              {e.text}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
