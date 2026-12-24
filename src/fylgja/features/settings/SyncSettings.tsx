import { knownHost, parseRepoUrl, tokenHelp } from '@norn-apps/git-sync'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { ItemPatch } from '../../library/library.ts'
import { useLibrary } from '../../library/LibraryContext.tsx'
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
      <h2 className="font-medium">Sync with a Git repository</h2>
      {status.state === 'off' || !repo ? <ConnectForm /> : <Connected />}
      <Conflicts />
    </section>
  )
}

function ConnectForm() {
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
    <div className="mt-1 text-sm">
      <p className="text-[var(--muted)]">
        Keep your library in a repository you own, so it’s backed up, has a full history, and is the
        same on each device where you connect it. Books, quotes, reading progress and goals sync.
        The files of your own EPUBs and PDFs stay on the device they’re on, and so do your feeds.
      </p>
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
        {status.state === 'syncing' && 'Syncing…'}
        {status.state === 'idle' && (last ? `Last synced ${last}.` : 'Not synced yet.')}
        {status.state === 'offline' &&
          `Offline. Changes are kept here and sync when you’re back online.${last ? ` Last synced ${last}.` : ''}`}
        {status.state === 'error' && (
          <span className="text-[var(--fg)]">
            Sync failed: {status.message}
            {status.needsReconnect && ' Disconnect and connect again with a new token.'}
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
            <span>Stop syncing on this device? Your library stays here and in the repository.</span>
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
  best: 'Best books flag',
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
