import { useLiveQuery } from 'dexie-react-hooks'
import { Compass, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { isLocalBook } from '../../books/local.ts'
import { useCatalog } from '../../books/hosted.ts'
import { db, type ShelfBook } from '../../db/db.ts'
import { useLibrary, useLibraryVersion } from '../../fylgja/library/LibraryContext.tsx'
import { authorName, shortTitle } from '../../lib/format.ts'
import { Cover } from '../../ui/Cover.tsx'
import { DropFiles } from '../add/DropFiles.tsx'
import { arrangeShelf, FILTERS, SORTS, type LibraryFilter, type LibrarySort } from './localBooks.ts'

const FORMAT_LABELS: Record<string, string> = { epub: 'EPUB', pdf: 'PDF', md: 'MD', txt: 'TXT' }

const VIEW_KEY = 'urdr.library.view'

function savedView(): { filter: LibraryFilter; sort: LibrarySort } {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}')
    return { filter: v.filter ?? 'all', sort: v.sort ?? 'recent' }
  } catch {
    return { filter: 'all', sort: 'recent' }
  }
}

export function FilesPage() {
  const navigate = useNavigate()
  const shelf = useLiveQuery(() => db.shelf.toArray(), [])
  const positions = useLiveQuery(() => db.positions.toArray(), [])
  const progress = new Map(positions?.map((p) => [p.bookId, p]) ?? [])

  const [view, setView] = useState(savedView)
  const [query, setQuery] = useState('')
  const changeView = (next: Partial<typeof view>) => {
    const v = { ...view, ...next }
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(v))
    } catch {
      // Private mode: the view just isn't remembered.
    }
  }
  // A book goes by its title in the library, which may have been put right there.
  useLibraryVersion()
  const pages = useLibrary().readable()
  // Every free book can be opened too, whether or not it's been saved.
  const onShelf = new Set(shelf?.map((b) => b.bookId))
  const free: ShelfBook[] = (useCatalog().data?.books ?? [])
    .filter((b) => !onShelf.has(b.id))
    .map((b) => ({ bookId: b.id, title: b.title, authors: b.authors, cover: b.cover, addedAt: 0 }))
  const titled = [...(shelf ?? []), ...free].map((b) => ({
    ...b,
    title: pages.get(b.bookId)?.title ?? b.title,
  }))
  const books = arrangeShelf(titled, progress, { ...view, query })

  return (
    // Files dropped here are added on the page for it, which shows how they get on.
    <DropFiles onDropped={() => void navigate('/add')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl">Library</h1>
        <Link
          to="/add"
          className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90"
        >
          <Compass className="size-4" aria-hidden /> Discover
        </Link>
      </div>
      <p className="mt-1 text-sm text-muted">
        Books you can open in Urdr: your own files, and the free ones. To add more, open Discover,
        or drop files here. Your files sync to your other devices if you’ve connected a GitHub
        repository.
      </p>

      {titled.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <label className="relative min-w-48 flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title or author"
              aria-label="Search your library"
              className="w-full rounded-full border border-border bg-bg py-1.5 pr-3 pl-8 text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={view.filter === f.id}
                onClick={() => changeView({ filter: f.id })}
                className={`rounded-full px-3 py-1 text-sm ${view.filter === f.id ? 'bg-fg text-bg' : 'text-muted hover:bg-surface-2 hover:text-fg'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <select
            value={view.sort}
            onChange={(e) => changeView({ sort: e.target.value as LibrarySort })}
            aria-label="Sort by"
            className="ml-auto rounded-md border border-border bg-bg px-2 py-1 text-sm"
          >
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {shelf?.length === 0 && titled.length === 0 && (
        <p className="mt-6 text-muted">
          Nothing here yet.{' '}
          <Link to="/add" className="text-accent underline">
            Add a book or a file
          </Link>
          .
        </p>
      )}
      {titled.length > 0 && books.length === 0 && (
        <p className="mt-8 text-muted">No books match.</p>
      )}

      <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {books.map((b) => {
          const format = isLocalBook(b.bookId) && FORMAT_LABELS[b.bookId.split('-')[0]]
          return (
            <li key={b.bookId}>
              {/* The cover opens the book where it was left; the title, all there is about it. */}
              <Link
                to={progress.has(b.bookId) ? `/read/${b.bookId}` : `/book/${b.bookId}`}
                state={{ from: '/files' }}
                aria-label={progress.has(b.bookId) ? `Continue ${b.title}` : b.title}
                className="block"
              >
                <Cover
                  book={{ id: b.bookId, title: b.title, authors: b.authors, cover: b.cover }}
                />
              </Link>
              <h2 className="mt-3 text-sm font-medium">
                <Link
                  to={`/book/${b.bookId}`}
                  state={{ from: '/files' }}
                  className="line-clamp-2 hover:underline"
                >
                  {shortTitle(b.title)}
                </Link>
              </h2>
              <p className="line-clamp-1 text-xs text-muted">
                {b.authors.map(authorName).join(', ') || 'Anonymous'}
              </p>
              {format && <p className="mt-0.5 text-[10px] text-muted">{format}</p>}
            </li>
          )
        })}
      </ul>
    </DropFiles>
  )
}
