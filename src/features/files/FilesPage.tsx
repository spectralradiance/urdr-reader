import { useLiveQuery } from 'dexie-react-hooks'
import { Search, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useCatalog } from '../../books/hosted.ts'
import { db, type ShelfBook } from '../../db/db.ts'
import { CategoryGroups, FavoriteGroup } from '../../fylgja/features/library/Sidebar.tsx'
import {
  useFields,
  useItems,
  useLibrary,
  useLibraryVersion,
} from '../../fylgja/library/LibraryContext.tsx'
import { ANY_OPTION } from '../../fylgja/library/sqlIndex.ts'
import { fieldFilter } from '../../fylgja/ui/FieldFilters.tsx'
import { authorName, shortTitle } from '../../lib/format.ts'
import { Cover } from '../../ui/Cover.tsx'
import { DropFiles } from '../add/DropFiles.tsx'
import { arrangeShelf, FILTERS, SORTS, type LibraryFilter, type LibrarySort } from './localBooks.ts'

const VIEW_KEY = 'urdr.library.order'

function savedSort(): LibrarySort {
  try {
    const { sort } = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}')
    return SORTS.some((s) => s.id === sort) ? sort : 'recent'
  } catch {
    return 'recent'
  }
}

export function FilesPage() {
  const navigate = useNavigate()
  const shelf = useLiveQuery(() => db.shelf.toArray(), [])
  // By the last time each was open, as long as it has a bookmark.
  const bookmarks = useLiveQuery(async () => {
    const opened = new Map((await db.positions.toArray()).map((p) => [p.bookId, p.updatedAt]))
    return (await db.bookmarks.toArray()).map((b) => ({
      ...b,
      updatedAt: Math.max(b.updatedAt, opened.get(b.bookId) ?? 0),
    }))
  }, [])
  const progress = new Map(bookmarks?.map((b) => [b.bookId, b]) ?? [])

  // Which books are shown goes in the address: going back to it finds them again, and the menu opens
  // it on all of them. Remembered, it would hide most of the user's books with little to say why.
  const [params, setParams] = useSearchParams()
  const { search } = useLocation()
  const filter: LibraryFilter = FILTERS.find((f) => f.id === params.get('show'))?.id ?? 'all'
  const [sort, setSort] = useState(savedSort)
  const [query, setQuery] = useState('')
  const changeSort = (next: LibrarySort) => {
    setSort(next)
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify({ sort: next }))
    } catch {
      // Private mode: the order just isn't remembered.
    }
  }
  // A book goes by its title in the library, which may have been put right there.
  useLibraryVersion()
  const library = useLibrary()
  const pages = library.readable()
  const everything = useItems()
  const fields = useFields()
  // Every free book can be opened too, whether or not it's been saved.
  const onShelf = new Set(shelf?.map((b) => b.bookId))
  const free: ShelfBook[] = (useCatalog().data?.books ?? [])
    .filter((b) => !onShelf.has(b.id))
    .map((b) => ({ bookId: b.id, title: b.title, authors: b.authors, cover: b.cover, addedAt: 0 }))
  const titled = [...(shelf ?? []), ...free].map((b) => ({
    ...b,
    title: pages.get(b.bookId)?.title ?? b.title,
  }))

  // The categories are those of the books' pages in the catalogue, chosen as they are there.
  const openable = new Set(titled.flatMap((b) => pages.get(b.bookId)?.id ?? []))
  const filed = everything.filter((i) => openable.has(i.id))
  const tag = params.get('tag') || undefined
  const best = params.get('best') === '1' || undefined
  const inGroups = fieldFilter(params, fields)
  const chosen = [
    ...(best ? [{ param: 'best', label: 'Favorites' }] : []),
    ...(tag ? [{ param: 'tag', label: tag }] : []),
    ...fields.flatMap((f) => {
      const name = inGroups[f.id]
      return name ? [{ param: `f.${f.id}`, label: name === ANY_OPTION ? f.name : name }] : []
    }),
  ]
  const within = chosen.length
    ? new Set(library.query({ tag, best, fields: inGroups }).map((i) => i.id))
    : null
  const books = arrangeShelf(
    within ? titled.filter((b) => within.has(pages.get(b.bookId)?.id ?? '')) : titled,
    progress,
    { filter, sort, query },
  )

  const set = (name: string, value: string | undefined) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }
  const categories = (folded: boolean) => (
    <nav aria-label="Browse by category" className="text-sm">
      <FavoriteGroup items={filed} filled />
      <CategoryGroups items={filed} filled folded={folded} />
    </nav>
  )

  return (
    // Files dropped here are added on the page for it, which shows how they get on.
    <DropFiles onDropped={() => void navigate('/add')}>
      <h1 className="font-serif text-3xl">Library</h1>
      <p className="mt-1 text-sm text-muted">
        Books you can open in Urdr: your own files, and the free ones. To add more, open Discover,
        or drop files here. Settings says how to have them on your other devices too.
      </p>

      <div className="mt-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <aside>
          {/* A new one for each choice, so it folds away and shows the books. */}
          <details
            key={chosen.map((c) => c.label).join()}
            className="mb-4 rounded-md border border-border p-3 touch:py-1 lg:hidden"
          >
            <summary className="cursor-pointer text-sm font-medium">Browse categories</summary>
            <div className="mt-3">{categories(true)}</div>
          </details>
          <div className="hidden lg:sticky lg:top-[calc(4.5rem+var(--music,0px))] lg:block lg:max-h-[calc(100dvh-5.5rem-var(--music,0px))] lg:overflow-y-auto lg:pr-2">
            {categories(false)}
          </div>
        </aside>
        <section aria-label="Books you can open" className="min-w-0">
          {titled.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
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
                    aria-pressed={filter === f.id}
                    onClick={() => set('show', f.id === 'all' ? undefined : f.id)}
                    className={`rounded-full px-3 py-1 text-sm ${filter === f.id ? 'bg-fg text-bg' : 'text-muted hover:bg-surface-2 hover:text-fg'}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <select
                value={sort}
                onChange={(e) => changeSort(e.target.value as LibrarySort)}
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

          {chosen.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              {chosen.map((c) => (
                <button
                  key={c.param}
                  type="button"
                  aria-label={`Stop filtering by ${c.label}`}
                  onClick={() => set(c.param, undefined)}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-2 py-0.5 pr-2 pl-3"
                >
                  {c.label}
                  <X aria-hidden size={14} />
                </button>
              ))}
              <span className="text-muted" aria-live="polite">
                {books.length} {books.length === 1 ? 'book' : 'books'}
              </span>
            </p>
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

          <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {books.map((b) => (
              <li key={b.bookId}>
                {/* The cover and the title both open the book's page, which has Continue on it. */}
                <Link
                  to={`/book/${b.bookId}`}
                  state={{ from: `/files${search}` }}
                  aria-label={b.title}
                  className="block"
                >
                  <Cover
                    book={{ id: b.bookId, title: b.title, authors: b.authors, cover: b.cover }}
                  />
                </Link>
                <h2 className="mt-3 text-sm font-medium">
                  <Link
                    to={`/book/${b.bookId}`}
                    state={{ from: `/files${search}` }}
                    className="line-clamp-2 hover:underline"
                  >
                    {shortTitle(b.title)}
                  </Link>
                </h2>
                <p className="line-clamp-1 text-xs text-muted">
                  {b.authors.map(authorName).join(', ') || 'Anonymous'}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </DropFiles>
  )
}
