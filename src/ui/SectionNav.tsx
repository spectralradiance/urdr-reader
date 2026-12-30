import { Link, useLocation, useSearchParams } from 'react-router'
import { BOOK_PAGES, MUSIC_VIEWS, musicView, type MusicView, type Section } from './sections.ts'

/** The pages of the part of the app the user is in, below the main menu. */
export function SectionNav({ section }: { section: Section | null }) {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  if (section !== 'books' && section !== 'music') return null

  const inMusic = pathname === '/music'
  /** Another view keeps the search and the filters, but leaves the album or genre that's open. */
  const musicUrl = (view: string) => {
    const next = new URLSearchParams(inMusic ? params : undefined)
    for (const name of ['album', 'artist', 'playlist', 'genre']) next.delete(name)
    next.set('view', view)
    return `/music?${next}`
  }
  const pages =
    section === 'books'
      ? BOOK_PAGES.map((p) => ({ ...p, on: p.to === pathname }))
      : (Object.keys(MUSIC_VIEWS) as MusicView[]).map((view) => ({
          to: musicUrl(view),
          label: MUSIC_VIEWS[view],
          on: inMusic && musicView(params) === view,
        }))

  return (
    <nav aria-label={section === 'books' ? 'Books' : 'Music'} className="mx-auto max-w-6xl px-4">
      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border pt-3 text-sm [scrollbar-width:none]">
        {pages.map(({ to, label, on }) => (
          <Link
            key={label}
            to={to}
            aria-current={on ? 'page' : undefined}
            className={`-mb-px shrink-0 touch:mb-0 border-b-2 px-3 py-2 touch:py-3 ${on ? 'border-accent font-medium' : 'border-transparent text-muted hover:text-fg'}`}
          >
            {label}
          </Link>
        ))}
      </div>
    </nav>
  )
}
