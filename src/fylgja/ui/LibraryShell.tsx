import { Outlet, useLocation } from 'react-router'
import { useItems, useLibraryContext } from '../library/LibraryContext.tsx'
import { PROVIDERS } from '../sources/index.ts'
import { WIKIQUOTE } from '../sources/wikiquote.ts'

/** Pages that use the width; the rest read better narrow. */
const WIDE = new Set(['/library', '/files', '/topics'])
/** Around every library page: anything wrong with its files. */
export function LibraryShell() {
  const { library, persistent } = useLibraryContext()
  // Re-render as files are read or written, for the list of problems.
  useItems()
  const { pathname } = useLocation()
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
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

      <div className="mt-12 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--muted)]">
        {[...Object.values(PROVIDERS), WIKIQUOTE].map((p) => (
          <p key={p.homepage}>
            <a href={p.homepage} className="underline" target="_blank" rel="noreferrer">
              {p.attribution}
            </a>
          </p>
        ))}
      </div>
    </div>
  )
}
