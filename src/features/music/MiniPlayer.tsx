import { Pause, Play, SkipForward } from 'lucide-react'
import { ListenMini } from '../listen/ListenPlayer.tsx'
import { player, usePlayer } from './player.ts'

const button = 'grid size-6 shrink-0 place-items-center rounded hover:bg-bg/60'

/**
 * Pausing and skipping what's playing, in a reader's top bar, with the name in a tooltip. The button
 * beside it has the rest (ReaderMusic.tsx).
 */
export function MiniPlayer() {
  const { queue, at, playing, bandcamp } = usePlayer()
  const track = queue[at]
  // Bandcamp's own player can't be reached from here.
  if (bandcamp) return null
  if (!track) return <ListenMini />
  return (
    <div
      role="region"
      aria-label="Music"
      title={[track.title, track.artist].filter(Boolean).join(' · ')}
      className="mr-1 flex max-w-60 min-w-0 items-center gap-0.5 rounded-full bg-surface-2 px-2 py-1 text-xs max-md:hidden"
    >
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
    </div>
  )
}
