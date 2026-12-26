import { ChevronDown, ChevronUp, ExternalLink, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { player, usePlayer } from './player.ts'

/** A theme colour as the six digits Bandcamp's player takes. */
function themeColor(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  // Builds shorten #000000 to #000.
  const hex = value.replace(/^#([\da-f])([\da-f])([\da-f])$/i, '#$1$1$2$2$3$3')
  return /^#[\da-f]{6}$/i.test(hex) ? hex.slice(1) : fallback
}

/**
 * Bandcamp's own player, in a corner of the window. Like the local player it stays while pages
 * change: taking it off the page would stop the music.
 */
export function BandcampDock() {
  const { bandcamp } = usePlayer()
  const [small, setSmall] = useState(false)
  const id = bandcamp?.id
  const src = useMemo(() => {
    if (!id) return ''
    const colors = `bgcol=${themeColor('--surface', 'ffffff')}/linkcol=${themeColor('--accent', '8a4b14')}`
    return `https://bandcamp.com/EmbeddedPlayer/${id.replace('/', '=')}/size=large/${colors}/artwork=small/transparent=true/`
  }, [id])
  if (!bandcamp) return null
  const button = 'grid size-7 shrink-0 place-items-center rounded hover:bg-surface-2'
  return (
    <section
      aria-label="Bandcamp player"
      className="fixed bottom-20 left-3 sm:bottom-3 z-40 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-xl border border-border bg-surface shadow-xl"
    >
      <div className="flex items-center gap-0.5 py-1 pr-1 pl-3 text-xs">
        <p className="min-w-0 flex-1 truncate">
          <span className="font-medium">{bandcamp.title}</span>{' '}
          <span className="text-muted">{bandcamp.artist}</span>
        </p>
        <a
          href={bandcamp.url}
          target="_blank"
          rel="noreferrer"
          className={button}
          aria-label="Open on Bandcamp"
          title="Open on Bandcamp"
        >
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
        <button
          type="button"
          onClick={() => setSmall(!small)}
          className={button}
          aria-expanded={!small}
          aria-label={small ? 'Show the player' : 'Shrink the player'}
          title={small ? 'Show the player' : 'Shrink the player (it goes on playing)'}
        >
          {small ? (
            <ChevronUp className="size-4" aria-hidden />
          ) : (
            <ChevronDown className="size-4" aria-hidden />
          )}
        </button>
        <button
          type="button"
          onClick={() => player.openBandcamp(null)}
          className={button}
          aria-label="Stop and close"
          title="Stop and close"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <iframe
        key={id}
        src={src}
        title={`${bandcamp.title}, by ${bandcamp.artist}`}
        allow="autoplay"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        // Out of sight rather than off the page, which would stop it.
        className="block w-full border-0"
        style={{ height: small ? 0 : 274 }}
      />
    </section>
  )
}
