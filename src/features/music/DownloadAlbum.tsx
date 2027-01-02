import { Check, Download, LoaderCircle, Play, X } from 'lucide-react'
import {
  canDownload,
  cancelDownloads,
  download,
  megabytes,
  removeDownloads,
  useDownloads,
  useWhere,
  whereIs,
} from './downloads.ts'
import { player } from './player.ts'
import type { Track } from './types.ts'

const button = 'flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm'
const main = `${button} bg-accent font-medium text-accent-fg`
const quiet = `${button} border border-border hover:bg-surface-2`

/**
 * Keeps an album or a playlist on a phone or tablet: a button to download it, then how that's going,
 * then one to take it off again. It's the main button until there's something to play.
 */
export function DownloadAlbum({ tracks }: { tracks: readonly Track[] }) {
  const { kept } = useDownloads()
  if (!canDownload() || !kept || !tracks.length) return null
  const away = tracks.filter((t) => whereIs(t) === 'away')
  const coming = tracks.filter((t) => whereIs(t) === 'coming')
  const here = tracks.length - away.length - coming.length
  if (coming.length)
    return (
      <button
        type="button"
        onClick={() => cancelDownloads(tracks)}
        title="Press to stop. What arrived is kept."
        className={here ? quiet : main}
      >
        <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden /> Downloading{' '}
        {(here + 1).toLocaleString()} of {(here + coming.length).toLocaleString()}
        <X className="size-3.5" aria-label="Stop" />
      </button>
    )
  if (away.length)
    return (
      <button type="button" onClick={() => void download(tracks)} className={here ? quiet : main}>
        <Download className="size-4" aria-hidden /> Download{' '}
        {here > 0 && `the other ${away.length.toLocaleString()} · `}
        {megabytes(away)}
      </button>
    )
  return (
    <button
      type="button"
      onClick={() => void removeDownloads(tracks)}
      title="Takes it off this device. It stays on your computer."
      className={quiet}
    >
      <Check className="size-4" aria-hidden /> Downloaded: remove
    </button>
  )
}

/** On an album's picture, on a phone or tablet: download it, or play it once it's here. */
export function AlbumButton({ title, tracks }: { title: string; tracks: Track[] }) {
  const { kept } = useDownloads()
  const where = useWhere(tracks)
  if (!canDownload() || !kept || !tracks.length) return null
  const [label, Icon, act] = {
    away: [`Download ${title}`, Download, () => void download(tracks)] as const,
    coming: [`Stop downloading ${title}`, LoaderCircle, () => cancelDownloads(tracks)] as const,
    here: [`Play ${title}`, Play, () => player.play(tracks)] as const,
  }[where]
  return (
    <button
      type="button"
      onClick={act}
      aria-label={label}
      className={`pointer-events-auto absolute right-2 bottom-2 grid size-10 place-items-center rounded-full shadow-md ${
        where === 'here' ? 'bg-accent text-accent-fg' : 'bg-bg/85 text-fg'
      }`}
    >
      <Icon
        className={`size-5 ${where === 'coming' ? 'text-accent motion-safe:animate-spin' : ''}`}
        aria-hidden
      />
    </button>
  )
}

/** How a download is going, on every page of the music. */
export function DownloadStatus() {
  const { left, total, error } = useDownloads()
  if (error)
    return (
      <p role="alert" className="mt-4 rounded-md border border-border p-3 text-sm">
        {error}
      </p>
    )
  if (!left) return null
  return (
    <p role="status" className="mt-4 flex items-center gap-3 text-sm text-muted">
      <span>
        Downloading song {(total - left + 1).toLocaleString()} of {total.toLocaleString()}. Keep
        Urdr open until it’s done.
      </span>
      <button
        type="button"
        onClick={() => cancelDownloads()}
        aria-label="Stop downloading"
        title="Stop downloading"
        className="hover:text-fg"
      >
        <X className="size-4" aria-hidden />
      </button>
    </p>
  )
}
