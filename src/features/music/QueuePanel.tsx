import { LoaderCircle } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Cover } from '../../fylgja/ui/Cover.tsx'
import { scaled } from '../../ui/touch.ts'
import { clock } from './collection.ts'
import { useDownloads, whereIs } from './downloads.ts'
import { useKept } from './marks.tsx'
import { nameKey, sameTitle, titleKeys } from './merge.ts'
import { Art } from './NowPlaying.tsx'
import { PlayIcon } from './PlayIcon.tsx'
import { player, usePlayer } from './player.ts'
import { RowScope } from './RowScope.tsx'
import type { Track } from './types.ts'

/** Also in the row's class below. */
const ROW = 44
/** Rows drawn beyond each edge of the list. */
const EXTRA = 8

/** What drops down from the music bar: the album's picture and the songs being played. */
export function QueuePanel() {
  const { queue, at } = usePlayer()
  const track = queue[at]
  if (!track) return null
  return (
    <div className="mx-auto flex max-w-6xl gap-4 px-4 py-4 sm:gap-6">
      <BigArt key={track.path} track={track} />
      <div className="flex h-[min(16rem,45dvh)] min-w-0 flex-1 flex-col">
        <p className="pb-2 text-xs text-muted">
          Song {(at + 1).toLocaleString()} of {queue.length.toLocaleString()}
        </p>
        <Songs />
      </div>
    </div>
  )
}

/** The picture in its files, or else the one the library has. */
function BigArt({ track }: { track: Track }) {
  const size = 'size-24 rounded-md sm:size-[min(16rem,45dvh)]'
  const { albums } = useKept()
  const kept = useMemo(() => {
    const [artist, title] = [nameKey(track.artist), titleKeys(track.album)]
    return albums.find((a) => nameKey(a.artist) === artist && sameTitle(titleKeys(a.title), title))
  }, [albums, track])
  return (
    <Art
      track={track}
      className={size}
      otherwise={
        <Cover
          url={kept?.coverUrl}
          title={track.album || track.title}
          byline={track.artist}
          type="album"
          size={size}
        />
      }
    />
  )
}

/** The queue. Only the rows in view are on the page, as it can be everything the user has. */
function Songs() {
  const { queue, at, playing } = usePlayer()
  useDownloads() // Drawn again as songs arrive.
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const row = scaled(ROW)

  // The song that's on stays in view, below the one before it.
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = Math.max(0, at - 1) * row
  }, [at, queue, row])

  const from = Math.max(0, Math.floor(top / row) - EXTRA)
  const to = from + Math.ceil(scaled(256) / row) + EXTRA * 2
  return (
    <div
      ref={box}
      onScroll={(e) => setTop(e.currentTarget.scrollTop)}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      <div style={{ height: queue.length * row }}>
        <ol aria-label="Playing" style={{ transform: `translateY(${from * row}px)` }}>
          {queue.slice(from, to).map((t, offset) => {
            const i = from + offset
            const on = i === at
            return (
              <li key={i} aria-current={on || undefined}>
                <button
                  type="button"
                  onClick={() => (on ? player.toggle() : player.jump(i))}
                  aria-label={`${on && playing ? 'Pause' : 'Play'} ${t.title}`}
                  className={`flex h-11 w-full items-center gap-3 rounded-md px-2 text-left ${on ? 'bg-accent/12 hover:bg-accent/18' : 'hover:bg-surface-2'}`}
                >
                  <span
                    className={`grid w-7 shrink-0 place-items-center text-xs tabular-nums ${on ? 'text-accent' : 'text-muted'}`}
                  >
                    {on ? (
                      <PlayIcon className="size-3.5" />
                    ) : whereIs(t) === 'coming' ? (
                      <LoaderCircle
                        className="size-3.5 motion-safe:animate-spin"
                        aria-label="Downloading"
                      />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={`block truncate text-sm ${on ? 'font-medium text-accent' : ''}`}
                    >
                      {t.title}
                    </span>
                    <span className="block truncate text-xs text-muted">{t.artist}</span>
                  </span>
                  {on && (
                    <span className="hidden h-9 min-w-0 flex-1 sm:block">
                      <RowScope playing={playing} />
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-xs text-muted tabular-nums">
                    {t.seconds ? clock(t.seconds) : ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
