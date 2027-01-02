import { useQuery } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { clearSavedCopies, isFileSource, isLocalBook, removedBooks } from '../../../books/local.ts'
import type { BookManifest } from '../../../books/types.ts'
import { db } from '../../../db/db.ts'
import { allTracks, toAlbums } from '../../../features/music/collection.ts'
import { canDownload, removeDownloads, useDownloads } from '../../../features/music/downloads.ts'
import { FINISHED } from '../../../features/reader/place.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { useBookSync, useBookSyncState } from '../../sync/SyncContext.tsx'

const size = (bytes: number) =>
  bytes < 1e6
    ? `${Math.max(1, Math.round(bytes / 1e3))} KB`
    : bytes < 1e9
      ? `${Math.round(bytes / 1e6)} MB`
      : `${(bytes / 1e9).toFixed(1)} GB`

const sizeOf = ({ source }: BookManifest) => (isFileSource(source) ? source.size : 0)

/** What takes up room on a phone or tablet, to clear. The computer's own files are never here. */
export function OnThisDevice() {
  const [room, setRoom] = useState<{ used: number; left: number } | null>(null)
  /** Counted again after each clearing. */
  const [cleared, setCleared] = useState(0)
  useEffect(() => {
    void navigator.storage
      ?.estimate?.()
      .then(({ usage, quota }) =>
        setRoom(usage && quota ? { used: usage, left: quota - usage } : null),
      )
  }, [cleared])
  const onCleared = () => setCleared((n) => n + 1)
  return (
    <div className="mt-6 text-sm">
      <h3 className="font-medium">On this device</h3>
      <p className="mt-1 text-[var(--muted)]">
        {room &&
          `Urdr takes up about ${size(room.used)} here, and the browser lets it use about ${size(room.left)} more. `}
        What you clear stays where it’s synced, with your place, notes and quotes, and can be
        downloaded again.
      </p>
      <div className="mt-3 divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">
        <Ebooks onCleared={onCleared} />
        <SavedCopies onCleared={onCleared} />
        {canDownload() && <Songs onCleared={onCleared} />}
      </div>
    </div>
  )
}

function Ebooks({ onCleared }: { onCleared: () => void }) {
  const library = useLibrary()
  useLibraryVersion()
  const books = useBookSync()
  const { stored, keep } = useBookSyncState()
  const here = useLiveQuery(
    async () => ({
      books: (await db.localBooks.toArray()).filter((b) => isLocalBook(b.id)),
      places: new Map((await db.bookmarks.toArray()).map((p) => [p.bookId, p.percent])),
      removed: await removedBooks(),
    }),
    [],
  )
  if (!here) return null
  const items = library.readable()
  const rows = here.books
    .filter((b) => stored.has(b.id))
    .map(({ id, manifest }) => {
      const item = items.get(id)
      const percent = here.places.get(id)
      const finished = item?.status === 'done' || (percent ?? 0) >= FINISHED
      const reading = !finished && (item?.status === 'in-progress' || percent !== undefined)
      return {
        id,
        title: item?.title ?? manifest.title,
        detail: finished
          ? 'Finished'
          : reading
            ? `Reading, ${Math.round((percent ?? 0) * 100)}%`
            : 'Not started',
        size: sizeOf(manifest),
        finished,
        reading,
      }
    })
  const only = here.books.length - rows.length
  const gone = [...here.removed].filter((id) => stored.has(id) && items.has(id)).length
  return (
    <Clear
      name="Ebooks"
      rows={rows}
      quick={[
        { label: 'Finished', of: rows.filter((r) => r.finished) },
        { label: 'All but the ones I’m reading', of: rows.filter((r) => !r.reading) },
      ]}
      clear={(ids) => books.clear(ids)}
      onCleared={onCleared}
    >
      {only > 0 && (
        <p>
          {only === 1 ? 'One ebook is' : `${only.toLocaleString()} ebooks are`} only on this device
          so far, and can’t be cleared until synced.
        </p>
      )}
      {keep !== 'chosen' && gone > 0 && (
        <p>
          {gone === 1 ? 'One you cleared isn’t' : `${gone.toLocaleString()} you cleared aren’t`}{' '}
          downloaded again by {gone === 1 ? 'itself' : 'themselves'}.{' '}
          <button type="button" className="underline" onClick={() => void books.bringBack()}>
            {gone === 1 ? 'Bring it back' : 'Bring them back'}
          </button>
        </p>
      )}
    </Clear>
  )
}

function SavedCopies({ onCleared }: { onCleared: () => void }) {
  const copies = useLiveQuery(() => db.savedCopies.toArray(), [])
  if (!copies?.length) return null
  return (
    <Clear
      name="Essays and papers you opened"
      rows={copies.map(({ id, manifest }) => ({
        id,
        title: manifest.title,
        size: sizeOf(manifest),
      }))}
      clear={clearSavedCopies}
      onCleared={onCleared}
    />
  )
}

function Songs({ onCleared }: { onCleared: () => void }) {
  const { kept } = useDownloads()
  // The list is kept on the device too, so this works away from the computer.
  const { data } = useQuery({
    queryKey: ['music-tracks'],
    queryFn: allTracks,
    enabled: Boolean(kept?.size),
  })
  if (!kept?.size || !data) return null
  const albums = toAlbums(data.filter((t) => kept.has(t.path)))
  return (
    <Clear
      name="Music"
      rows={albums.map((a) => ({
        id: a.key,
        title: a.title,
        detail: `${a.artist} · ${a.tracks.length} ${a.tracks.length === 1 ? 'song' : 'songs'}`,
        size: a.tracks.reduce((n, t) => n + t.size, 0),
      }))}
      clear={async (ids) => {
        const chosen = new Set(ids)
        await removeDownloads(albums.filter((a) => chosen.has(a.key)).flatMap((a) => a.tracks))
        return ids.length
      }}
      onCleared={onCleared}
    />
  )
}

interface Row {
  id: string
  title: string
  detail?: string
  size: number
}

/** A list of one kind of download, largest first, to tick and clear. */
function Clear({
  name,
  rows,
  quick = [],
  clear,
  onCleared,
  children,
}: {
  name: string
  rows: Row[]
  /** Ready-made choices. */
  quick?: { label: string; of: Row[] }[]
  /** Returns how many it could clear. */
  clear: (ids: string[]) => Promise<number>
  onCleared: () => void
  children?: React.ReactNode
}) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const total = (of: Row[]) => of.reduce((n, r) => n + r.size, 0)
  const chosen = rows.filter((r) => ticked.has(r.id))

  const run = async () => {
    setBusy(true)
    setSaid('')
    try {
      const n = await clear(chosen.map((r) => r.id))
      setTicked(new Set())
      setSaid(
        n === chosen.length
          ? `Cleared ${n.toLocaleString()}.`
          : `Cleared ${n.toLocaleString()} of ${chosen.length.toLocaleString()}. No other copy of the rest could be found, so they stay.`,
      )
      onCleared()
    } catch (e) {
      console.warn('Nothing was cleared', e)
      setSaid(
        'Nothing was cleared: Urdr couldn’t check that there are other copies. Try again when this is connected.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="p-3">
      <summary className="cursor-pointer">
        {name}{' '}
        <span className="text-[var(--muted)]">
          {rows.length ? `${rows.length.toLocaleString()}, ${size(total(rows))}` : 'none'}
        </span>
      </summary>
      <div className="mt-3 grid gap-3">
        {rows.length > 0 && (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Choose">
              {[...quick, { label: 'All', of: rows }].map((q) => (
                <button
                  key={q.label}
                  type="button"
                  disabled={!q.of.length}
                  onClick={() => setTicked(new Set(q.of.map((r) => r.id)))}
                  className="rounded-full border border-[var(--border)] px-3 py-1 hover:border-[var(--accent)] disabled:opacity-50"
                >
                  {q.label} ({q.of.length.toLocaleString()})
                </button>
              ))}
              {ticked.size > 0 && (
                <button type="button" className="underline" onClick={() => setTicked(new Set())}>
                  None
                </button>
              )}
            </div>
            <ul className="max-h-80 overflow-y-auto rounded-md border border-[var(--border)]">
              {rows
                .toSorted((a, b) => b.size - a.size)
                .map((r) => (
                  <li key={r.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-1.5 touch:py-2.5">
                      <input
                        type="checkbox"
                        checked={ticked.has(r.id)}
                        onChange={() => {
                          const next = new Set(ticked)
                          if (!next.delete(r.id)) next.add(r.id)
                          setTicked(next)
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{r.title}</span>
                        {r.detail && (
                          <span className="block truncate text-xs text-[var(--muted)]">
                            {r.detail}
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-[var(--muted)] tabular-nums">
                        {size(r.size)}
                      </span>
                    </label>
                  </li>
                ))}
            </ul>
            <div>
              <button
                type="button"
                disabled={busy || !chosen.length}
                onClick={() => void run()}
                className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-60"
              >
                {busy
                  ? 'Clearing…'
                  : chosen.length
                    ? `Clear ${chosen.length.toLocaleString()} from this device (${size(total(chosen))})`
                    : 'Clear from this device'}
              </button>
            </div>
          </>
        )}
        <p role="status" className="empty:hidden">
          {said}
        </p>
        {children}
      </div>
    </details>
  )
}
