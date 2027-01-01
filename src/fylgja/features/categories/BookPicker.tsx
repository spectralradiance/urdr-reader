import { useState } from 'react'
import { Link } from 'react-router'
import { inCategory, type CategoryRef } from '../../library/library.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { Cover } from '../../ui/Cover.tsx'
import { Dialog, DoneButton } from '../../ui/Dialog.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

/** Everything in the library as a checklist, to fill one category. Ticking saves at once. */
export function BookPicker({ category, onClose }: { category: CategoryRef; onClose: () => void }) {
  const library = useLibrary()
  useLibraryVersion()
  const [find, setFind] = useState('')
  const [error, setError] = useState<string | null>(null)
  const rows = library.query({ text: find, sort: 'title' })
  const isIn = (id: string) => inCategory(library.getItem(id)!, category)

  return (
    <Dialog title={`Add books to “${category.name}”`} onClose={onClose}>
      <input
        ref={focusOnMount}
        type="search"
        aria-label="Find a book"
        placeholder="Find by title or author"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        className={`${fieldClass} w-full`}
      />
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
      <ul className="mt-3 min-h-40 flex-1 overflow-y-auto">
        {rows.map((row) => (
          <li key={row.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-md px-1.5 py-1.5 hover:bg-[var(--surface-2)]">
              <input
                type="checkbox"
                checked={isIn(row.id)}
                onChange={(e) =>
                  void library.setCategory([row.id], category, e.target.checked).then(
                    () => setError(null),
                    (err: unknown) => setError(err instanceof Error ? err.message : String(err)),
                  )
                }
              />
              <Cover url={row.coverUrl} title={row.title} type={row.type} size="h-12 w-8" />
              <span className="min-w-0 flex-1 text-sm">
                {row.title}
                <span className="block truncate text-xs text-[var(--muted)]">
                  {row.people.join(', ')}
                </span>
              </span>
            </label>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="p-2 text-sm text-[var(--muted)]">
            Nothing in your catalogue matches.{' '}
            <Link to={`/add?${new URLSearchParams({ q: find.trim() })}`} className="underline">
              Look for it in Discover
            </Link>
          </li>
        )}
      </ul>
      <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3">
        <span className="text-xs text-[var(--muted)]" aria-live="polite">
          {library.items().filter((i) => isIn(i.id)).length} in this category. Changes save as you
          tick.
        </span>
        <DoneButton />
      </div>
    </Dialog>
  )
}
