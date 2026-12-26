import { NavLink, Outlet, useLocation } from 'react-router'
import { useItems, useLibraryContext } from '../library/LibraryContext.tsx'
import { PROVIDERS } from '../sources/index.ts'

const TABS = [
  { to: '/library', label: 'Books' },
  { to: '/files', label: 'Read here' },
  { to: '/people', label: 'Authors' },
  { to: '/stats', label: 'Year in books' },
  { to: '/search', label: 'Find books' },
]
/** Pages that use the width; the rest read better narrow. */
const WIDE = new Set(['/library', '/files'])
/** Reached from the header rather than from the library. */
const APART = new Set(['/quotes', '/settings'])

/** Around every library page: its tabs, and anything wrong with its files. */
export function LibraryShell() {
  const { library, persistent } = useLibraryContext()
  // Re-render as files are read or written, for the list of problems.
  const count = useItems().filter((i) => i.type !== 'album').length
  const { pathname } = useLocation()
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      {!APART.has(pathname) && (
        <nav
          aria-label="Library"
          className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] border-[var(--border)] text-sm"
        >
          {TABS.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `-mb-px shrink-0 border-b-2 px-3 py-2 ${
                  isActive
                    ? 'border-[var(--accent)] font-medium'
                    : 'border-transparent text-[var(--muted)] hover:text-[var(--fg)]'
                }`
              }
            >
              {label}
              {to === '/library' && count > 0 && (
                <span className="ml-1.5 text-xs text-[var(--muted)]">{count}</span>
              )}
            </NavLink>
          ))}
        </nav>
      )}

      {!persistent && (
        <p role="alert" className="mb-4 rounded-md border border-[var(--border)] p-3 text-sm">
          This browser can’t store files for this site (private windows often can’t), so your
          library will be lost when you close the tab.
        </p>
      )}
      {library.problems.length > 0 && (
        <details className="mb-4 rounded-md border border-[var(--border)] p-3 text-sm">
          <summary>
            {library.problems.length} library {library.problems.length === 1 ? 'file' : 'files'}{' '}
            couldn’t be read and {library.problems.length === 1 ? 'was' : 'were'} skipped
          </summary>
          <ul className="mt-2 list-disc pl-5 text-[var(--muted)]">
            {library.problems.map((p) => (
              <li key={p.path}>
                <code>{p.path}</code>: {p.message}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className={WIDE.has(pathname) ? '' : 'mx-auto max-w-3xl'}>
        <Outlet />
      </div>

      <div className="mt-12 space-y-1 text-xs text-[var(--muted)]">
        {Object.values(PROVIDERS).map((p) => (
          <p key={p.id}>
            <a href={p.homepage} className="underline" target="_blank" rel="noreferrer">
              {p.attribution}
            </a>
          </p>
        ))}
      </div>
    </div>
  )
}
