import { useEffect, useRef } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { pagesOf, SECTION_LABEL, type Section } from './sections.ts'

/** The pages of the part of the app the user is in, below the main menu. */
export function SectionNav({ section }: { section: Section | null }) {
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const pages = section ? pagesOf(section, pathname, params) : []
  const current = pages.find((p) => p.on)?.label
  const here = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    // On a phone they don't all fit. Only sideways, so the page stays where it is.
    const link = here.current
    const row = link?.parentElement
    if (!link || !row) return
    row.scrollLeft = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2
  }, [current])
  if (!section) return null

  return (
    <nav aria-label={SECTION_LABEL[section]} className="mx-auto max-w-6xl px-4">
      <div className="relative flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border pt-3 text-sm [scrollbar-width:none]">
        {pages.map(({ to, label, on }) => (
          <Link
            key={label}
            ref={on ? here : undefined}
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
