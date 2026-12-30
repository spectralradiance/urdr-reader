import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  inDesktopApp,
  libraryFolder,
  showBooksFolder,
  showLibraryFolder,
} from '../../storage/folderFileStore.ts'

/** Says where the desktop app keeps the library. A browser has no folder to show. */
export function LibraryFolder() {
  const desktop = inDesktopApp()
  const { data } = useQuery({
    queryKey: ['library-folder'],
    queryFn: libraryFolder,
    enabled: desktop,
  })
  const [error, setError] = useState<string | null>(null)
  if (!desktop) return null
  return (
    <section className="mt-10 text-sm">
      <h2 className="text-base font-medium">Your library folder</h2>
      <p className="mt-1 text-[var(--muted)]">
        Every book, author, quote and category is a small file here, saved as soon as you change it.
        Every ebook you add is copied into the books folder inside it, and files you put there are
        added to Urdr. To back it all up by hand, copy this folder.
      </p>
      <p className="mt-2 font-mono break-all select-text">{data}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[
          { label: 'Show folder', show: showLibraryFolder },
          { label: 'Show ebooks', show: showBooksFolder },
        ].map(({ label, show }) => (
          <button
            key={label}
            type="button"
            onClick={() =>
              show().then(
                () => setError(null),
                (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
              )
            }
            className="rounded-md border border-[var(--border)] px-4 py-2 hover:border-[var(--accent)]"
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2">
          {error}
        </p>
      )}
    </section>
  )
}
