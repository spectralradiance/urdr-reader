import { BookOpen, Disc3, Film } from 'lucide-react'
import { useState } from 'react'
import type { MediaType } from '../model/types.ts'

const ICONS = { book: BookOpen, album: Disc3, movie: Film } satisfies Record<MediaType, unknown>

/** A cover shown from the source's own image service; never copied into the library. */
export function Cover({
  url,
  title,
  type,
  size: wanted,
}: {
  url?: string
  title: string
  type: MediaType
  /** Classes for its size, when not the usual. */
  size?: string
}) {
  const [failed, setFailed] = useState<string | null>(null)
  // Albums are square; books and posters are tall.
  const size = wanted ?? (type === 'album' ? 'h-20 w-20' : 'h-24 w-16')
  const box = `${size} shrink-0 rounded-sm border border-[var(--border)] bg-[var(--surface-2)]`
  if (!url || failed === url) {
    const Icon = ICONS[type]
    return (
      <div className={`${box} flex items-center justify-center text-[var(--muted)]`}>
        <Icon aria-hidden size={20} />
      </div>
    )
  }
  return (
    <img
      src={url}
      alt={`Cover of ${title}`}
      loading="lazy"
      className={`${box} object-cover`}
      onError={() => setFailed(url)}
    />
  )
}
