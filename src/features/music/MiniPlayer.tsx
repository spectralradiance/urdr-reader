import { Disc3, Pause, Play, SkipForward } from 'lucide-react'
import { Link } from 'react-router'
import { ListenMini } from '../listen/ListenPlayer.tsx'
import { player, usePlayer } from './player.ts'

const button = 'grid size-6 shrink-0 place-items-center rounded hover:bg-bg/60'

/** What's playing, in a reader's top bar, with the name in a tooltip. */
export function MiniPlayer() {
  const { queue, at, playing, bandcamp } = usePlayer()
  const track = queue[at]
  if (!track && !bandcamp) return <ListenMini />
  return (
    <div
      role="region"
      aria-label="Music"
      title={track ? `${track.title} · ${track.artist}` : undefined}
      className="mr-1 flex max-w-60 min-w-0 items-center gap-0.5 rounded-full bg-surface-2 px-2 py-1 text-xs max-md:hidden"
    >
      {track && !bandcamp ? (
        <>
          <button
            type="button"
            onClick={() => player.toggle()}
            className={button}
            aria-label={playing ? 'Pause music' : 'Play music'}
          >
            {playing ? (
              <Pause className="size-3.5" aria-hidden />
            ) : (
              <Play className="size-3.5" aria-hidden />
            )}
          </button>
          <button
            type="button"
            onClick={() => player.skip(1)}
            className={button}
            aria-label="Next song"
          >
            <SkipForward className="size-3.5" aria-hidden />
          </button>
        </>
      ) : (
        <Disc3 className="size-4 shrink-0 text-accent" aria-hidden />
      )}
      <Link
        to={bandcamp ? '/music?view=bandcamp' : '/music'}
        className="sr-only"
        title="Go to your music"
      >
        {bandcamp
          ? `Bandcamp: ${bandcamp.title}`
          : [track.title, track.artist].filter(Boolean).join(' · ')}
      </Link>
    </div>
  )
}
