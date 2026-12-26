import { ExternalLink } from 'lucide-react'
import { musicLinks } from './links.ts'

/** A record's or an artist's pages on Bandcamp, Encyclopaedia Metallum and DarkLyrics. */
export function AlbumLinks(props: Parameters<typeof musicLinks>[0]) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {musicLinks(props).map((l) => (
        <a
          key={l.label}
          href={l.url}
          title={l.title}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-muted underline hover:text-fg"
        >
          {l.label}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      ))}
    </p>
  )
}
