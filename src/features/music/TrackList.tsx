import { Heart, ListPlus, Pause, Play, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DoneButton, Dialog } from '../../fylgja/ui/Dialog.tsx'
import { fieldClass } from '../../fylgja/ui/controls.tsx'
import { clock } from './collection.ts'
import { player, usePlayer } from './player.ts'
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
  const { queue, at, playing } = usePlayer()
  const current = queue[at]?.path
  const { saved } = useSaved()
  const favorites = new Set(saved?.favorites)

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
          return (
            <li
              key={t.path}
              aria-current={on || undefined}
              className={`group flex items-center gap-1 rounded-md px-1 ${
                on
                  ? 'bg-accent/12 shadow-[inset_3px_0_0_var(--accent)] hover:bg-accent/18'
                  : 'hover:bg-surface'
              }`}
              style={{ height: ROW }}
            >
              <button
                type="button"
                onClick={() => (on ? player.toggle() : player.play(tracks, i))}
                aria-label={`${on && playing ? 'Pause' : 'Play'} ${t.title}`}
                className="flex h-full min-w-0 flex-1 items-center gap-3 text-left"
              >
                <span
                  className={`grid w-7 shrink-0 place-items-center text-xs tabular-nums ${on ? 'text-accent' : 'text-muted'}`}
                >
                  {on ? (
                    <>
                      <PlayingBars moving={playing} className="group-hover:hidden" />
                      <span className="hidden group-hover:block">
                        {playing ? (
                          <Pause className="size-3.5" aria-hidden />
                        ) : (
                          <Play className="size-3.5" aria-hidden />
                        )}
                      </span>
                    </>
                  ) : numbered && t.track ? (
                    t.track
                  ) : (
                    <Play className="size-3.5" aria-hidden />
                  )}
                </span>
                <span className="min-w-0 flex-2">
                  <span className={`block truncate text-sm ${on ? 'font-medium text-accent' : ''}`}>
                    {t.title}
                  </span>
                  <span className="block truncate text-xs text-muted">{t.artist}</span>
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

/** Bars that rise and fall while the song plays, and rest when it's paused. */
function PlayingBars({ moving, className }: { moving: boolean; className: string }) {
  return (
    <span aria-hidden className={`flex h-3.5 items-end gap-0.5 ${className}`}>
      {['0.9s', '0.7s', '1.1s', '0.8s'].map((duration, i) => (
        <span
          key={duration}
          className="playing-bar h-full w-[3px] rounded-full bg-accent"
          style={{
            animationDuration: duration,
            animationDelay: `${i * -0.35}s`,
            animationPlayState: moving ? 'running' : 'paused',
          }}
        />
      ))}
    </span>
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
