import {
  knownHost,
  parseRepoUrl,
  startSignIn,
  tokenHelp,
  type DriveKind,
  type SignIn,
} from '@norn-apps/git-sync'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { ItemPatch } from '../../library/library.ts'
import { useLibrary } from '../../library/LibraryContext.tsx'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { googleReady, googleSignIn } from '../../sync/googleSignIn.ts'
import type { SyncConflict } from '../../sync/mergeRecords.ts'
import { useSyncController, useSyncState } from '../../sync/SyncContext.tsx'
import { fieldClass } from '../../ui/controls.tsx'
import { timeAgo } from '../../ui/time.ts'

const buttonClass =
  'rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-60'

export function SyncSettings() {
  const { status, repo } = useSyncState()
  return (
    <section id="sync" className="mt-10">
      <h2 className="font-medium">Sync</h2>
      {status.state === 'off' || !repo ? <ConnectForm /> : <Connected />}
      <Conflicts />
    </section>
  )
}

const DRIVE_NAME: Record<DriveKind, string> = { dropbox: 'Dropbox', googledrive: 'Google Drive' }

function ConnectForm() {
  const [place, setPlace] = useState<'git' | DriveKind>('git')
  return (
    <div className="mt-1 text-sm">
      <p className="text-[var(--muted)]">
        Keep your library in a place you own, so it’s backed up and is the same on each device where
        you connect it. Books, quotes, reading progress and goals sync. The files of your own EPUBs
        and PDFs stay on the device they’re on, and so do your feeds.
      </p>
      <label className="mt-4 grid gap-1">
        <span className="font-medium">Sync with</span>
        <select
          value={place}
          onChange={(e) => setPlace(e.target.value as typeof place)}
          className={fieldClass}
        >
          <option value="git">A Git repository</option>
          <option value="dropbox">Dropbox</option>
          <option value="googledrive">Google Drive</option>
        </select>
      </label>
      {place === 'git' && <GitForm />}
      {place === 'dropbox' && <DropboxForm />}
      {place === 'googledrive' && <GoogleForm />}
    </div>
  )
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

function Unregistered({ drive }: { drive: DriveKind }) {
  return (
    <p className="mt-4">
      This copy of Urdr isn’t registered with {DRIVE_NAME[drive]} yet. The README’s “Cloud drives”
      section says how.
    </p>
  )
}

/** Dropbox shows a code to paste here, so this works in any browser. */
function DropboxForm() {
  const controller = useSyncController()
  const [signIn, setSignIn] = useState<SignIn | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = import.meta.env.VITE_DROPBOX_KEY
  if (!id) return <Unregistered drive="dropbox" />

  const begin = async () => {
    setError(null)
    try {
      const next = await startSignIn('dropbox', { id })
      setSignIn(next)
      window.open(next.url, '_blank', 'noopener')
    } catch (e) {
      setError(errorText(e))
    }
  }
  const finish = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await controller.connectDrive('dropbox', { id }, await signIn!.finish(code))
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <div className="mt-4 grid gap-4">
      <p className="text-[var(--muted)]">
        Your library goes in an “Urdr” folder in your Dropbox, as ordinary files. Urdr can’t see the
        rest of it. Dropbox keeps earlier versions for 30 days or more.
      </p>
      {signIn ? (
        <form onSubmit={(e) => void finish(e)} className="grid gap-4">
          <label className="grid gap-1">
            <span className="font-medium">Paste the code Dropbox shows</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className={fieldClass}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy || !code.trim()} className={buttonClass}>
              {busy ? 'Connecting…' : 'Connect'}
            </button>
            <a href={signIn.url} target="_blank" rel="noreferrer" className="underline">
              Open Dropbox’s page again
            </a>
          </div>
        </form>
      ) : (
        <div>
          <button type="button" onClick={() => void begin()} className={buttonClass}>
            Sign in to Dropbox
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

/** Only in the desktop app: Google gives a page in a browser no lasting sign-in. */
function GoogleForm() {
  const controller = useSyncController()
  const [ready, setReady] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (inDesktopApp()) void googleReady().then(setReady)
  }, [])

  if (!inDesktopApp())
    return (
      <p className="mt-4">
        Google Drive works in the desktop app only: it doesn’t give a browser a lasting sign-in. To
        sync with a phone or browser, use Dropbox or a Git repository.
      </p>
    )
  if (ready === null) return null
  if (!ready) return <Unregistered drive="googledrive" />

  const connect = async () => {
    setBusy(true)
    setError(null)
    try {
      const { client, token } = await googleSignIn()
      await controller.connectDrive('googledrive', client, token)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <div className="mt-4 grid gap-4">
      <p className="text-[var(--muted)]">
        Your library goes in an “Urdr” folder in your Google Drive, as ordinary files. Urdr can’t
        see the rest of it. Google keeps earlier versions for 30 days.
      </p>
      <div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void connect()}
          className={buttonClass}
        >
          {busy ? 'Waiting for your browser…' : 'Sign in to Google Drive'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

function GitForm() {
  const controller = useSyncController()
  const [url, setUrl] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  let help: { url: string; steps: string } | null = null
  try {
    const { origin } = parseRepoUrl(url)
    const host = knownHost(origin)
    if (host) help = tokenHelp({ host, origin })
  } catch {
    help = null
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await controller.connect(url, token)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <div>
      <form onSubmit={(e) => void submit(e)} className="mt-4 grid gap-4">
        <div>
          <p className="font-medium">1. Make an empty private repository</p>
          <p className="mt-1 text-[var(--muted)]">
            On GitHub, GitLab, Codeberg, or your own Forgejo or Gitea. Already syncing on another
            device? Use that repository.
          </p>
        </div>
        <label className="grid gap-1">
          <span className="font-medium">2. Paste its address</span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://codeberg.org/you/library"
            autoComplete="off"
            spellCheck={false}
            className={fieldClass}
          />
        </label>
        <div className="grid gap-1">
          <label htmlFor="sync-token" className="font-medium">
            3. Paste an access token for it
          </label>
          <p className="text-[var(--muted)]">
            {help ? (
              <>
                <a href={help.url} target="_blank" rel="noreferrer" className="underline">
                  Make one here
                </a>
                . {help.steps}
              </>
            ) : (
              'Make one in your Git host’s settings, with permission to read and write the repository’s contents and nothing else.'
            )}{' '}
            The token stays in this browser.
          </p>
          <input
            id="sync-token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className={fieldClass}
          />
        </div>
        {error && <p role="alert">{error}</p>}
        <div>
          <button
            type="submit"
            disabled={busy || !url.trim() || !token.trim()}
            className={buttonClass}
          >
            {busy ? 'Connecting…' : 'Connect'}
          </button>
        </div>
      </form>
    </div>
  )
}

function Connected() {
  const controller = useSyncController()
  const { status, repo } = useSyncState()
  const [confirming, setConfirming] = useState(false)
  if (!repo) return null
  const drive = repo.host === 'dropbox' || repo.host === 'googledrive'
  const last = 'lastSynced' in status && status.lastSynced ? timeAgo(status.lastSynced) : null

  return (
    <div className="mt-2 grid gap-3 text-sm">
      <p>
        Syncing with{' '}
        <a href={repo.webUrl} target="_blank" rel="noreferrer" className="underline">
          {repo.name}
        </a>
        .
      </p>
      {!repo.isPrivate && (
        <p role="alert" className="rounded-md border border-[var(--border)] p-3">
          This repository is public: anyone can see your library, notes included. Make it private in
          its settings on your Git host if that isn’t what you want.
        </p>
      )}
      <p aria-live="polite" className="text-[var(--muted)]">
        {status.state === 'syncing' &&
          (!status.files
            ? 'Syncing…'
            : status.files.done < status.files.total
              ? `Getting your library: ${status.files.done.toLocaleString()} of ${status.files.total.toLocaleString()} files…`
              : `Saving ${status.files.total.toLocaleString()} files on this device…`)}
        {status.state === 'idle' && (last ? `Last synced ${last}.` : 'Not synced yet.')}
        {status.state === 'offline' &&
          `Offline. Changes are kept here and sync when you’re back online.${last ? ` Last synced ${last}.` : ''}`}
        {status.state === 'error' && (
          <span className="text-[var(--fg)]">
            Sync failed: {status.message}
            {status.needsReconnect &&
              ` Disconnect and ${drive ? 'sign in again' : 'connect again with a new token'}.`}
          </span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void controller.syncNow()}
          disabled={status.state === 'syncing'}
          className={buttonClass}
        >
          Sync now
        </button>
        {confirming ? (
          <>
            <span>
              Stop syncing on this device? Your library stays here and in the{' '}
              {drive ? 'drive' : 'repository'}.
            </span>
            <button
              type="button"
              className="underline"
              onClick={() => {
                controller.disconnect()
                setConfirming(false)
              }}
            >
              Disconnect
            </button>
            <button type="button" className="underline" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className="underline" onClick={() => setConfirming(true)}>
            Disconnect
          </button>
        )}
      </div>
    </div>
  )
}

/** Fields the user can set back to the losing value. */
const RESTORABLE = new Set([
  'status',
  'rating',
  'notes',
  'title',
  'year',
  'coverUrl',
  'ownership',
  'link',
  'review',
  'pages',
  'series',
])

const FIELD_LABEL: Record<string, string> = {
  status: 'Status',
  rating: 'Rating',
  notes: 'Notes',
  title: 'Title',
  year: 'Year',
  coverUrl: 'Cover',
  removed: 'Removed',
  file: 'File',
  credits: 'Credits',
  ownership: 'Ownership',
  best: 'Favorite',
  link: 'Link',
  review: 'Review',
  pages: 'Pages',
  series: 'Series',
  quotes: 'A quote',
}

function show(value: unknown): string {
  if (value === undefined || value === null || value === '') return '(empty)'
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return text.length > 120 ? `${text.slice(0, 120)}…` : text
}

function Conflicts() {
  const controller = useSyncController()
  const library = useLibrary()
  const { conflicts } = useSyncState()
  const [error, setError] = useState<string | null>(null)
  if (conflicts.length === 0) return null

  const restore = async (c: SyncConflict, index: number) => {
    const id = /^items\/(.+)\.json$/.exec(c.path)?.[1]
    if (!id) return
    try {
      await library.update(id, { [c.field]: c.other ?? null } as ItemPatch)
      controller.dismissConflict(index)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="mt-6 text-sm">
      <h3 className="font-medium">Edits made on two devices</h3>
      <p className="mt-1 text-[var(--muted)]">
        The same thing was changed differently on two devices. The latest edit was kept; you can
        switch to the other one.
      </p>
      {error && <p role="alert">{error}</p>}
      <ul className="mt-3 divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">
        {conflicts.map((c, i) => {
          const id = /^items\/(.+)\.json$/.exec(c.path)?.[1]
          return (
            <li key={`${c.path}-${c.field}-${i}`} className="grid gap-1 p-3">
              <p>
                {id ? (
                  <Link to={`/item/${id}`} className="font-medium underline">
                    {c.title}
                  </Link>
                ) : (
                  <span className="font-medium">{c.title}</span>
                )}{' '}
                · {FIELD_LABEL[c.field] ?? c.field}
              </p>
              <p className="text-[var(--muted)]">
                Kept: {show(c.kept)}. From {c.otherFrom}: {show(c.other)}.
              </p>
              <div className="flex gap-3">
                {id && RESTORABLE.has(c.field) && library.getItem(id) && (
                  <button type="button" className="underline" onClick={() => void restore(c, i)}>
                    Use the other edit
                  </button>
                )}
                <button
                  type="button"
                  className="underline"
                  onClick={() => controller.dismissConflict(i)}
                >
                  Dismiss
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
