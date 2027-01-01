import { Play } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLibrary } from '../../fylgja/library/LibraryContext.tsx'
import { HttpError } from '../../fylgja/sources/http.ts'
import { fieldClass } from '../../fylgja/ui/controls.tsx'
import { findBandcamp, lookUpRelease } from './findBandcamp.ts'
import { musicLinks } from './links.ts'
import type { KeptAlbum } from './merge.ts'
import { player } from './player.ts'
import type { BandcampRelease } from './types.ts'

/**
 * Plays an album in Bandcamp's own player, for when its songs aren't on this device. Its page is
 * looked for the first time, and kept with the album if that is in the library. The address can be
 * given by hand when it isn't found. Goes in a wrapping row of buttons.
 */
export function PlayOnBandcamp({
  title,
  artist,
  kept,
  main = false,
}: {
  title: string
  artist: string
  kept?: Pick<KeptAlbum, 'id' | 'bandcamp'>
  /** There's no other way to play it here. */
  main?: boolean
}) {
  const library = useLibrary()
  const [state, setState] = useState<{
    busy?: true
    ask?: string
    /** Its page, when it can only be played there. */
    there?: string
  }>({})
  const [address, setAddress] = useState('')
  const looking = useRef<AbortController | null>(null)
  useEffect(() => () => looking.current?.abort(), [])

  const play = async (find: (signal: AbortSignal) => Promise<BandcampRelease | null>) => {
    const controller = new AbortController()
    looking.current?.abort()
    looking.current = controller
    setState({ busy: true })
    try {
      const release = await find(controller.signal)
      if (controller.signal.aborted) return
      if (!release) return setState({ ask: 'Its Bandcamp page wasn’t found.' })
      if (release.embeds === false)
        return setState({
          ask: 'The artist lets this album be played only on Bandcamp itself.',
          there: release.url,
        })
      if (kept) await library.linkBandcamp(kept.id, release)
      player.openBandcamp(release)
      setState({})
    } catch (e) {
      if (controller.signal.aborted) return
      setState({
        ask:
          e instanceof HttpError && e.status === 503
            ? 'MusicBrainz, which knows where albums are, is busy. Try again in a moment.'
            : `That didn’t work: ${(e as Error).message}`,
      })
    }
  }

  const start = () => {
    if (kept?.bandcamp) player.openBandcamp({ title, artist, ...kept.bandcamp })
    else void play((signal) => findBandcamp({ title, artist }, signal))
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (address.trim()) void play((signal) => lookUpRelease(address.trim(), signal))
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={state.busy}
        className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm disabled:opacity-60 ${
          main ? 'bg-accent font-medium text-accent-fg' : 'border border-border hover:bg-surface-2'
        }`}
      >
        <Play className="size-4" aria-hidden />{' '}
        {state.busy ? 'Looking on Bandcamp…' : 'Play on Bandcamp'}
      </button>
      {main && kept?.bandcamp && !state.ask && (
        <button
          type="button"
          onClick={() => setState({ ask: 'Is that the wrong album?' })}
          className="px-1 text-sm text-muted underline hover:text-fg"
        >
          Wrong album?
        </button>
      )}
      {state.ask && (
        <form onSubmit={submit} className="order-last basis-full space-y-2 text-sm">
          <p role="alert">
            {state.ask} You can{' '}
            <a
              href={state.there ?? musicLinks({ artist, album: title })[0].url}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {state.there ? 'open it there' : 'look for it there'}
            </a>
            {state.there
              ? ', or paste the address of another copy.'
              : ' and paste its address here.'}
          </p>
          <div className="flex max-w-lg gap-2">
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              aria-label="Address of the album on Bandcamp"
              placeholder="artist.bandcamp.com/album/name"
              className={`${fieldClass} min-w-0 flex-1`}
            />
            <button
              type="submit"
              disabled={!address.trim()}
              className="rounded-md border border-border px-4 py-1.5 hover:bg-surface-2 disabled:opacity-50"
            >
              Play
            </button>
          </div>
        </form>
      )}
    </>
  )
}
