import { Link } from 'react-router'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { ItemCover } from '../../ui/ItemCover.tsx'
import { ProgressEditor } from '../../ui/ProgressEditor.tsx'
import { ReadButton } from '../../ui/ReadButton.tsx'

const MOST = 4

/** The books being read, latest first, to carry on with or to update. */
export function ReadingNow() {
  const library = useLibrary()
  useLibraryVersion()
  const rows = library.query({ type: 'book', status: 'in-progress', sort: 'recent' })
  if (rows.length === 0) return null
  return (
    <section aria-labelledby="reading-now" className="mb-8">
      <h2 id="reading-now" className="font-medium">
        Reading now
        {rows.length > MOST && (
          <Link to="/library?status=in-progress" className="ml-2 text-sm underline">
            See all {rows.length}
          </Link>
        )}
      </h2>
      <ul className="mt-3 grid gap-3 md:grid-cols-2">
        {rows.slice(0, MOST).map((row) => (
          <li
            key={row.id}
            className="flex gap-3 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3"
          >
            <ItemCover item={row} />
            <div className="min-w-0 flex-1">
              <Link to={`/item/${row.id}`} className="font-medium hover:underline">
                {row.title}
              </Link>
              <p className="mb-2 truncate text-sm text-[var(--muted)]">{row.people.join(', ')}</p>
              <ProgressEditor item={library.getItem(row.id)!} />
              {row.readerId && (
                <p className="mt-2">
                  <ReadButton readerId={row.readerId} begun />
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
