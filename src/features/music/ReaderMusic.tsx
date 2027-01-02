import { Music, Pause, Play, SkipBack, SkipForward, Volume2 } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { hasMusic } from '../../ui/sections.ts'
import { useAmbient } from '../ambient/ambient.ts'
import { SoundControls } from '../ambient/SoundControls.tsx'
import { Sheet } from '../reader/Sheet.tsx'
import { Art } from './NowPlaying.tsx'
import { player, usePlayer } from './player.ts'

const TITLE = hasMusic ? 'Music' : 'Background sounds'

/** Opens the music and the background sounds beside what's being read; lit while either plays. */
export function ReaderMusicButton({
  className,
  icon,
  label = false,
}: {
  className: string
  icon: string
  /** Words beside the picture, where there's room. */
  label?: boolean
}) {
  const sounds = useAmbient()
  const music = usePlayer()
  const on = sounds.playing || music.playing || Boolean(music.bandcamp)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${className} ${on ? 'text-accent' : ''}`}
        aria-label={on ? `${TITLE} (playing)` : TITLE}
        title={TITLE}
      >
        <Music className={icon} aria-hidden />
        {label && TITLE}
      </button>
      {/* On the page itself: a bar that moves or blurs would hold the panel inside it. */}
      {open && createPortal(<Panel onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

/** Keys that turn pages in the readers, which mustn't while this is open. */
const TURNS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ']

function Panel({ onClose }: { onClose: () => void }) {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (!TURNS.includes(e.key)) return
    e.stopImmediatePropagation()
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener, { capture: true })
    return () => window.removeEventListener('keydown', listener, { capture: true })
  }, [])

  return (
    <Sheet side="right" title={TITLE} onClose={onClose}>
      <div className="p-2">
        {hasMusic && (
          <>
            <Song />
            <h3 className="mt-6 mb-4 border-t border-border pt-5 font-medium">Background sounds</h3>
          </>
        )}
        <SoundControls />
      </div>
    </Sheet>
  )
}

/** What's playing, with what's wanted most while reading; the rest is on the music's own page. */
function Song() {
  const { queue, at, playing, bandcamp, volume } = usePlayer()
  const track = queue[at]
  const button = 'grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface-2'
  return (
    <section aria-label="Music" className="text-sm">
      {track && !bandcamp ? (
        <>
          <div className="flex items-center gap-3">
            <Art key={track.path} track={track} className="size-14 rounded" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{track.title}</p>
              <p className="truncate text-xs text-muted">
                {[track.artist, track.album].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-1">
            <button
              type="button"
              onClick={() => player.skip(-1)}
              aria-label="Previous song"
              className={button}
            >
              <SkipBack className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => player.toggle()}
              aria-label={playing ? 'Pause music' : 'Play music'}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-fg"
            >
              {playing ? (
                <Pause className="size-5" aria-hidden />
              ) : (
                <Play className="size-5" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={() => player.skip(1)}
              aria-label="Next song"
              className={button}
            >
              <SkipForward className="size-4" aria-hidden />
            </button>
            <label className="ml-2 flex min-w-0 flex-1 items-center gap-2 text-muted">
              <Volume2 className="size-4 shrink-0" aria-hidden />
              <span className="sr-only">Volume of the music</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                onChange={(e) => player.setVolume(Number(e.target.value))}
                className="h-1 min-w-0 flex-1 accent-[var(--accent)] touch:h-8"
              />
            </label>
          </div>
        </>
      ) : (
        <p className="text-muted">
          {bandcamp
            ? `In Bandcamp’s player: ${[bandcamp.title, bandcamp.artist].filter(Boolean).join(' · ')}`
            : 'No music is playing.'}
        </p>
      )}
      <Link
        to={bandcamp ? '/music?view=bandcamp' : '/music'}
        className="mt-3 inline-block underline"
      >
        Go to your music
      </Link>
    </section>
  )
}
