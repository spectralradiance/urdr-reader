import { Check, Download, X } from 'lucide-react'
import {
  canDownload,
  cancelDownloads,
  download,
  megabytes,
  removeDownloads,
  useDownloads,
} from './downloads.ts'
import type { Track } from './types.ts'

const button =
  'flex items-center gap-1.5 rounded-full border border-border px-4 py-1.5 text-sm hover:bg-surface-2'

/** Keeps an album or a playlist on a phone or tablet. Nothing on the computer, which has it. */
export function DownloadAlbum({ tracks }: { tracks: readonly Track[] }) {
  const { kept } = useDownloads()
  if (!canDownload() || !kept || !tracks.length) return null
  const missing = tracks.filter((t) => !kept.has(t.path))
  if (!missing.length)
    return (
      <button
        type="button"
        onClick={() => void removeDownloads(tracks)}
        title="Takes it off this device. It stays on your computer."
        className={button}
      >
        <Check className="size-4" aria-hidden /> Downloaded: remove
      </button>
    )
  return (
    <button type="button" onClick={() => void download(tracks)} className={button}>
      <Download className="size-4" aria-hidden /> Download {megabytes(missing)}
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
        onClick={cancelDownloads}
        aria-label="Stop downloading"
        title="Stop downloading"
        className="hover:text-fg"
      >
        <X className="size-4" aria-hidden />
      </button>
    </p>
  )
}
