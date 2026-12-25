import { BookOpen, Disc3, Film } from 'lucide-react'
import { useState } from 'react'
import type { MediaType } from '../model/types.ts'
import { coverSizes, titleHue } from './coverImage.ts'

const ICONS = { book: BookOpen, album: Disc3, movie: Film } satisfies Record<MediaType, unknown>

/** A cover shown from the source's own image service; never copied into the library. */
export function Cover({
  url,
  title,
  byline,
  type,
  size: wanted,
}: {
  url?: string
  title: string
  /** Under the title, on a cover drawn for a book that has none. */
  byline?: string
  type: MediaType
  /** Classes for its size, when not the usual. */
  size?: string
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const [noLarge, setNoLarge] = useState(false)
  // Albums are square; books and posters are tall.
  const size = wanted ?? (type === 'album' ? 'h-20 w-20' : 'h-24 w-16')
  const box = `${size} shrink-0 rounded-sm border border-[var(--border)] bg-[var(--surface-2)]`
  if (!url || failed === url) {
    // Given a size, it's drawn large enough to read a title on.
    if (wanted && byline !== undefined) {
      const hue = titleHue(title)
      return (
        <div
          className={`${size} flex shrink-0 flex-col justify-between overflow-hidden rounded-sm p-2.5 text-left`}
          style={{ background: `hsl(${hue} 35% 28%)`, color: `hsl(${hue} 40% 92%)` }}
          aria-hidden
        >
          <span className="line-clamp-5 font-serif text-sm leading-snug font-semibold">
            {title}
          </span>
          <span className="line-clamp-2 text-[11px] opacity-80">{byline}</span>
        </div>
      )
    }
    const Icon = ICONS[type]
    return (
      <div className={`${box} flex items-center justify-center text-[var(--muted)]`}>
        <Icon aria-hidden size={20} />
      </div>
    )
  }
  return (
    <img
      {...(noLarge ? undefined : coverSizes(url))}
      src={url}
      alt={`Cover of ${title}`}
      loading="lazy"
      className={`${box} object-cover`}
      onError={() => (!noLarge && coverSizes(url) ? setNoLarge(true) : setFailed(url))}
    />
  )
}
