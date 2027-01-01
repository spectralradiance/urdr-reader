import { Disc3 } from 'lucide-react'
import { useLayoutEffect, useSyncExternalStore } from 'react'
import { Link } from 'react-router'
import { scaled } from '../../ui/touch.ts'
import { NowPlaying } from './NowPlaying.tsx'
import { player, usePlayer } from './player.ts'

const SHOWN = 'urdr.music-bar'
/** Also in the bar's class below. */
const HEIGHT = 56

/** Whether the bar is shown on pages other than Music, which always has it. */
let shown = localStorage.getItem(SHOWN) === '1'
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
const useShown = () => useSyncExternalStore(subscribe, () => shown)
function toggle() {
  shown = !shown
  localStorage.setItem(SHOWN, shown ? '1' : '0')
  for (const f of listeners) f()
}

/** Shows or hides the music bar; lit while music is on. */
export function MusicButton() {
  const { playing, bandcamp } = usePlayer()
  const open = useShown()
  const active = playing || Boolean(bandcamp)
  const label = open ? 'Hide the music bar' : 'Show the music bar'
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-label={active ? `${label} (music is on)` : label}
      title={label}
      className={`rounded-md p-1.5 ${open ? 'bg-surface-2' : ''} ${active ? 'text-accent' : 'text-muted hover:text-fg'}`}
    >
      <Disc3 className="size-4.5" aria-hidden />
    </button>
  )
}

/** The music controls, under the main menu. `always` is for the music's own page. */
export function MusicBar({ always }: { always: boolean }) {
  const { queue, at, bandcamp } = usePlayer()
  const open = useShown()
  const track = queue[at]
  const visible = always ? Boolean(track) : open

  // What sticks to the top of the page sits below the bar.
  useLayoutEffect(() => {
    if (!visible) return
    const root = document.documentElement.style
    root.setProperty('--music-bar', `${scaled(HEIGHT)}px`)
    return () => void root.removeProperty('--music-bar')
  }, [visible])

  if (!visible) return null
  if (track && !bandcamp) return <NowPlaying onMusic={always} />
  return (
    <div role="region" aria-label="Music" className="border-t border-border">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 text-sm">
        <p className="min-w-0 flex-1 truncate text-muted">
          {bandcamp
            ? `In Bandcamp’s player: ${[bandcamp.title, bandcamp.artist].filter(Boolean).join(' · ')}`
            : 'Nothing is playing.'}
        </p>
        {bandcamp && track && (
          <button type="button" onClick={() => player.toggle()} className="shrink-0 underline">
            Back to {track.title}
          </button>
        )}
        {!always && (
          <Link to={bandcamp ? '/music?view=bandcamp' : '/music'} className="shrink-0 underline">
            Go to your music
          </Link>
        )}
      </div>
    </div>
  )
}
