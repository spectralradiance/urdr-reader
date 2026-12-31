import {
  AudioLines,
  Disc3,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersVertical,
  Volume2,
  X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { clock, coverUrl } from './collection.ts'
import { useCoverVersion } from './coverVersion.ts'
import { QueuePanel } from './QueuePanel.tsx'
import { player, usePlayer, usePlayerTime } from './player.ts'
import { changesSound, useSound } from './sound.ts'
import { SoundPanel } from './SoundPanel.tsx'
import type { Track } from './types.ts'
import { Visualizer } from './Visualizer.tsx'

const SONGS = 'urdr.music-songs'

/**
 * Whether the album and its songs are open under the bar, remembered apart for the Music page. They
 * begin open elsewhere; there, the page itself usually shows them.
 */
function useSongs(onMusic: boolean): [boolean, () => void] {
  const place = onMusic ? 'music' : 'elsewhere'
  const [open, setOpen] = useState(() => {
    const read = (at: string, usual: boolean) =>
      (localStorage.getItem(`${SONGS}.${at}`) ?? (usual ? '1' : '0')) === '1'
    return { music: read('music', false), elsewhere: read('elsewhere', true) }
  })
  const toggle = () => {
    localStorage.setItem(`${SONGS}.${place}`, open[place] ? '0' : '1')
    setOpen({ ...open, [place]: !open[place] })
  }
  return [open[place], toggle]
}

/** The full controls, for the bar under the main menu. What they open is below them. */
export function NowPlaying({ onMusic }: { onMusic: boolean }) {
  const { queue, at, playing, shuffle, repeat, volume } = usePlayer()
  const [songs, toggleSongs] = useSongs(onMusic)
  const [sounds, setSounds] = useState(false)
  const [pictures, setPictures] = useState(false)
  const settings = useSound()
  const changed = changesSound(settings) || (settings.on && settings.speed !== 1)
  const track = queue[at]
  if (!track) return null
  const button = 'grid size-9 shrink-0 place-items-center rounded-full hover:bg-surface-2'
  return (
    <div role="region" aria-label="Now playing" className="border-t border-border">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 touch:max-lg:gap-2">
        <Art key={track.path} track={track} className="size-10 rounded" />
        <div className="min-w-0 flex-1 sm:max-w-56 touch:max-lg:max-w-40">
          <p className="truncate text-sm font-medium">{track.title}</p>
          <p className="truncate text-xs text-muted">
            {[track.artist, track.album].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => player.toggleShuffle()}
            aria-pressed={shuffle}
            aria-label="Shuffle"
            title="Shuffle"
            className={`${button} max-sm:hidden ${shuffle ? 'text-accent' : 'text-muted'}`}
          >
            <Shuffle className="size-4" aria-hidden />
          </button>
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
            aria-label={playing ? 'Pause' : 'Play'}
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
          <button
            type="button"
            onClick={() => player.toggleRepeat()}
            aria-pressed={repeat}
            aria-label="Repeat the queue"
            title="Repeat the queue"
            className={`${button} max-sm:hidden touch:max-lg:hidden ${repeat ? 'text-accent' : 'text-muted'}`}
          >
            <Repeat className="size-4" aria-hidden />
          </button>
        </div>
        <Seek />
        <label className="hidden items-center gap-2 text-muted lg:flex">
          <Volume2 className="size-4" aria-hidden />
          <span className="sr-only">Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={volume}
            onChange={(e) => player.setVolume(Number(e.target.value))}
            className="h-1 w-20 touch:h-8 accent-[var(--accent)]"
          />
        </label>
        <button
          type="button"
          onClick={toggleSongs}
          aria-expanded={songs}
          aria-label="Album art and songs"
          title="Album art and songs"
          className={`${button} ${songs ? 'text-accent' : 'text-muted'}`}
        >
          <ListMusic className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setPictures(!pictures)}
          aria-expanded={pictures}
          aria-label="Visualization"
          title="Visualization"
          className={`${button} max-sm:hidden ${pictures ? 'text-accent' : 'text-muted'}`}
        >
          <AudioLines className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setSounds(!sounds)}
          aria-expanded={sounds}
          aria-label="Equalizer and effects"
          title={changed ? 'Equalizer and effects (on)' : 'Equalizer and effects'}
          className={`${button} ${sounds || changed ? 'text-accent' : 'text-muted'}`}
        >
          <SlidersVertical className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => player.stop()}
          aria-label="Stop"
          title="Stop"
          className={`${button} text-muted`}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {songs && (
        <div className="border-t border-border">
          <QueuePanel />
        </div>
      )}
      {pictures && (
        <div className="border-t border-border">
          <Visualizer
            playing={playing}
            caption={[track.title, track.artist].filter(Boolean).join(' · ')}
          />
        </div>
      )}
      {sounds && (
        <div className="max-h-[45dvh] overflow-y-auto border-t border-border">
          <SoundPanel />
        </div>
      )}
    </div>
  )
}

function Seek() {
  const time = usePlayerTime()
  const length = player.length()
  return (
    <div className="hidden min-w-0 flex-1 items-center gap-2 text-xs text-muted tabular-nums sm:flex">
      <span>{clock(time)}</span>
      <input
        type="range"
        min={0}
        max={Math.max(1, Math.floor(length))}
        value={time}
        aria-label="Place in the song"
        aria-valuetext={`${clock(time)} of ${clock(length)}`}
        onChange={(e) => player.seek(Number(e.target.value))}
        className="h-1 min-w-0 flex-1 touch:h-8 accent-[var(--accent)]"
      />
      <span>{clock(length)}</span>
    </div>
  )
}

/** An album's picture, or a record where it has none. */
export function Art({
  track,
  className,
  otherwise,
}: {
  track: Track
  className: string
  /** Shown when there's no picture, instead of the record. */
  otherwise?: ReactNode
}) {
  const version = useCoverVersion()
  /** Tried again once more covers have been found. */
  const [failedAt, setFailedAt] = useState<number>()
  const box = `${className} shrink-0 border border-border bg-surface-2`
  if (failedAt === version)
    return (
      otherwise ?? (
        <div className={`${box} grid place-items-center text-muted`} aria-hidden>
          <Disc3 className="size-1/3" />
        </div>
      )
    )
  return (
    <img
      src={coverUrl(track)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailedAt(version)}
      className={`${box} object-cover`}
    />
  )
}
