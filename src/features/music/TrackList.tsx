import { Download, Heart, ListPlus, LoaderCircle, Pause, Play, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DoneButton, Dialog } from '../../fylgja/ui/Dialog.tsx'
import { fieldClass } from '../../fylgja/ui/controls.tsx'
import { clock } from './collection.ts'
import { canDownload, cancelDownloads, download, useDownloads, whereIs } from './downloads.ts'
import { player, usePlayer } from './player.ts'
import { RowScope } from './RowScope.tsx'
import { addToPlaylist, newPlaylist, toggleFavorite, useSaved } from './saved.ts'
import type { Track } from './types.ts'

const ROW = 48
/** Rows drawn beyond each edge of the window. */
const EXTRA = 12

/** Songs in rows. Only those near the window are on the page, so tens of thousands are no slower. */
export function TrackList({
  tracks,
  numbered = false,
  onRemove,
}: {
  tracks: Track[]
  /** Shows each song's number on its album. */
  numbered?: boolean
  onRemove?: (track: Track) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState({ from: 0, to: 40 })
  const [adding, setAdding] = useState<Track | null>(null)
  const { queue, at, playing, waiting } = usePlayer()
  const current = queue[at]?.path
  const { saved } = useSaved()
  const favorites = new Set(saved?.favorites)
  // Drawn again as songs arrive.
  const { kept } = useDownloads()
  const device = canDownload()

  useLayoutEffect(() => {
    const measure = () => {
      const top = box.current?.getBoundingClientRect().top ?? 0
      const from = Math.max(0, Math.floor(-top / ROW) - EXTRA)
      const to = Math.max(from, Math.ceil((window.innerHeight - top) / ROW) + EXTRA)
      setRange((old) => (old.from === from && old.to === to ? old : { from, to }))
    }
    measure()
    window.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [tracks])

  const icon =
    'grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg'
  return (
    <div ref={box} className="relative" style={{ height: tracks.length * ROW }}>
      <ul style={{ transform: `translateY(${range.from * ROW}px)` }}>
        {tracks.slice(range.from, range.to).map((t, offset) => {
          const i = range.from + offset
          const on = t.path === current
          const liked = favorites.has(t.path)
          const where = whereIs(t)
          const loading = where === 'coming' || (on && waiting)
          return (
            <li
              key={t.path}
              aria-current={on || undefined}
              className={`flex items-center gap-1 rounded-md px-1 ${
                on
                  ? 'bg-accent/12 shadow-[inset_3px_0_0_var(--accent)] hover:bg-accent/18'
                  : 'hover:bg-surface'
              }`}
              style={{ height: ROW }}
            >
              <button
                type="button"
                // For a moment, what's on the device isn't known.
                disabled={device && !kept}
                onClick={() => {
                  if (where === 'coming') cancelDownloads([t])
                  else if (on) player.toggle()
                  else if (where === 'here') player.play(tracks, i)
                  else void download([t], true)
                }}
                aria-label={`${loading ? 'Stop downloading' : on && playing ? 'Pause' : where === 'away' ? 'Download' : 'Play'} ${t.title}`}
                title={loading ? 'Downloading. Press to stop' : undefined}
                className="flex h-full min-w-0 flex-1 items-center gap-3 text-left"
              >
                <span
                  className={`grid w-7 shrink-0 place-items-center text-xs tabular-nums ${on ? 'text-accent' : 'text-muted'}`}
                >
                  {device && !kept ? null : loading ? (
                    <LoaderCircle
                      className="size-4 text-accent motion-safe:animate-spin"
                      aria-hidden
                    />
                  ) : on && playing ? (
                    <Pause className="size-3.5" aria-hidden />
                  ) : where === 'away' ? (
                    <Download className="size-4" aria-hidden />
                  ) : numbered && t.track && !on && !device ? (
                    t.track
                  ) : (
                    <Play className="size-3.5" aria-hidden />
                  )}
                </span>
                {numbered && device && t.track && (
                  <span className="w-5 shrink-0 text-right text-xs text-muted tabular-nums">
                    {t.track}
                  </span>
                )}
                <span className="flex h-full min-w-0 flex-2 items-center gap-4">
                  <span className="min-w-0">
                    <span
                      className={`block truncate text-sm ${on ? 'font-medium text-accent' : ''}`}
                    >
                      {t.title}
                    </span>
                    <span className="block truncate text-xs text-muted">{t.artist}</span>
                  </span>
                  {on && (
                    <span className="hidden h-10 min-w-0 flex-1 sm:block">
                      <RowScope playing={playing} />
                    </span>
                  )}
                </span>
                {!numbered && (
                  <span className="hidden min-w-0 flex-1 truncate text-xs text-muted sm:block">
                    {t.album}
                  </span>
                )}
                <span className="w-12 shrink-0 text-right text-xs text-muted tabular-nums">
                  {t.seconds ? clock(t.seconds) : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toggleFavorite(t)}
                disabled={!saved}
                aria-pressed={liked}
                aria-label={`Favorite ${t.title}`}
                title="Favorite"
                className={icon}
              >
                <Heart
                  className={`size-4 ${liked ? 'fill-current text-accent' : ''}`}
                  aria-hidden
                />
              </button>
              <button
                type="button"
                onClick={() => setAdding(t)}
                aria-label={`Add ${t.title} to a playlist`}
                title="Add to a playlist"
                className={icon}
              >
                <ListPlus className="size-4" aria-hidden />
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={() => onRemove(t)}
                  aria-label={`Take ${t.title} out of this playlist`}
                  title="Take out of this playlist"
                  className={icon}
                >
                  <X className="size-4" aria-hidden />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {adding && <AddDialog tracks={[adding]} onClose={() => setAdding(null)} />}
    </div>
  )
}

/** Puts songs in the queue, a playlist, or a new playlist. */
export function AddDialog({ tracks, onClose }: { tracks: Track[]; onClose: () => void }) {
  const { saved } = useSaved()
  const [name, setName] = useState('')
  const [done, setDone] = useState<string | null>(null)
  useEffect(() => {
    if (!done) return
    const timer = setTimeout(onClose, 700)
    return () => clearTimeout(timer)
  }, [done, onClose])
  const row = 'block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-surface-2'
  return (
    <Dialog
      title={tracks.length === 1 ? `Add “${tracks[0].title}”` : `Add ${tracks.length} songs`}
      onClose={onClose}
    >
      {done ? (
        <p role="status" className="py-4 text-sm">
          Added to {done}.
        </p>
      ) : (
        <>
          <div className="min-h-0 overflow-y-auto">
            {tracks.some((t) => whereIs(t) !== 'away') && (
              <button
                type="button"
                className={row}
                onClick={() => {
                  player.add(tracks)
                  setDone('the queue')
                }}
              >
                Play after what’s on now
              </button>
            )}
            {saved?.playlists.map((p) => (
              <button
                key={p.id}
                type="button"
                className={row}
                onClick={() => {
                  addToPlaylist(p.id, tracks)
                  setDone(p.name)
                }}
              >
                {p.name} <span className="text-muted">{p.tracks.length}</span>
              </button>
            ))}
          </div>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              newPlaylist(name.trim(), tracks)
              setDone(name.trim())
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!saved}
              aria-label="Name for a new playlist"
              placeholder="New playlist"
              className={`${fieldClass} min-w-0 flex-1`}
            />
            {name.trim() ? (
              <button
                type="submit"
                className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-fg"
              >
                Create
              </button>
            ) : (
              <DoneButton />
            )}
          </form>
        </>
      )}
    </Dialog>
  )
}
