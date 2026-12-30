import { useLiveQuery } from 'dexie-react-hooks'
import {
  BookUp,
  Check,
  CircleAlert,
  FolderOpen,
  Library,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { Link } from 'react-router'
import {
  deleteLocalBook,
  ImportError,
  importFile,
  isLocalBook,
  isBookFile,
  BOOK_FILE_ACCEPT,
  persistStorage,
} from '../../books/local.ts'
import { useCatalog } from '../../books/hosted.ts'
import { db, type ShelfBook } from '../../db/db.ts'
import { useLibrary, useLibraryVersion } from '../../fylgja/library/LibraryContext.tsx'
import { authorName, shortTitle } from '../../lib/format.ts'
import { BookFlag } from '../../fylgja/ui/BookFlag.tsx'
import { Cover } from '../../ui/Cover.tsx'
import {
  arrangeShelf,
  FILTERS,
  isFinished,
  SORTS,
  type LibraryFilter,
  type LibrarySort,
} from './localBooks.ts'

const FORMAT_LABELS: Record<string, string> = { epub: 'EPUB', pdf: 'PDF', md: 'MD', txt: 'TXT' }

type ImportRow = {
  key: string
  name: string
  state: 'working' | 'added' | 'exists' | 'error'
  message?: string
  bookId?: string
}

/** Imported books are deleted from the device; hosted ones just leave the shelf. */
const removeBook = async (b: ShelfBook) => {
  if (isLocalBook(b.bookId)) {
    if (
      !window.confirm(
        `Delete “${b.title}” from this device? Saved quotes are kept, and so are copies on your other devices.`,
      )
    )
      return
    await deleteLocalBook(b.bookId)
  } else {
    await db.shelf.delete(b.bookId)
  }
}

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

  // ---- Importing ----
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [imports, setImports] = useState<ImportRow[]>([])
  const [dragging, setDragging] = useState(false)
  const update = (key: string, patch: Partial<ImportRow>) =>
    setImports((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const importFiles = async (files: File[]) => {
    const epubs = files.filter(isBookFile)
    const others = files.filter((f) => !epubs.includes(f))
    const rows: ImportRow[] = [
      ...epubs.map((f) => ({ key: crypto.randomUUID(), name: f.name, state: 'working' as const })),
      ...others.map((f) => ({
        key: crypto.randomUUID(),
        name: f.name,
        state: 'error' as const,
        message: 'Not an EPUB, PDF, Markdown or text file.',
      })),
    ]
    setImports((prev) => [...rows, ...prev.filter((r) => r.state !== 'working')])
    if (epubs.length) void persistStorage()
    // One at a time: parsing is heavy, and the rows fill in as each finishes.
    for (const [i, file] of epubs.entries()) {
      const key = rows[i].key
      try {
        const result = await importFile(file)
        update(key, {
          state: result.status,
          bookId: result.id,
          name: result.title,
          message: result.status === 'exists' ? 'Already in your library.' : undefined,
        })
      } catch (e) {
        update(key, {
          state: 'error',
          message:
            e instanceof ImportError ? e.message : `Couldn't import: ${(e as Error).message}`,
        })
      }
    }
  }

  /** Everything readable in a folder and the folders inside it; the rest is passed over. */
  const importFolder = (files: File[]) =>
    importFiles(
      files
        .filter(isBookFile)
        .toSorted((a, b) => a.webkitRelativePath.localeCompare(b.webkitRelativePath)),
    )

  const tally = (state: ImportRow['state']) => imports.filter((r) => r.state === state).length
  const left = tally('working')

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    void importFiles([...e.dataTransfer.files])
  }

  return (
    <div
      className="relative min-h-[60vh]"
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={onDrop}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl">Read here</h1>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => folderInput.current?.click()}
            disabled={left > 0}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-medium hover:border-accent disabled:opacity-60"
          >
            <FolderOpen className="size-4" aria-hidden /> Add a folder
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90"
          >
            <BookUp className="size-4" aria-hidden /> Add files
          </button>
        </div>
        <input
          ref={(el) => {
            folderInput.current = el
            if (el) el.webkitdirectory = true
          }}
          type="file"
          hidden
          onChange={(e) => {
            void importFolder([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        <input
          ref={fileInput}
          type="file"
          accept={BOOK_FILE_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            void importFiles([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
      </div>
      <p className="mt-1 text-sm text-muted">
        Books you can open in Urdr. Add DRM-free EPUBs, PDFs, Markdown or text files from your
        device, or drop them here. Each gets a page in your library, and syncs to your other devices
        if you’ve connected a GitHub repository.
      </p>

      {imports.length > 0 && (
        <>
          {imports.length > 1 && (
            <p aria-live="polite" className="mt-5 text-sm text-muted">
              {left > 0 && `${left} of ${imports.length} still to read · `}
              {tally('added')} added
              {tally('exists') > 0 && ` · ${tally('exists')} already here`}
              {tally('error') > 0 && ` · ${tally('error')} couldn’t be opened`}
            </p>
          )}
          <ul className="mt-2 max-h-96 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-surface p-3 text-sm">
            {imports.map((r) => (
              <li key={r.key} className="flex items-start gap-2">
                {r.state === 'working' ? (
                  <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-muted" />
                ) : r.state === 'error' ? (
                  <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" />
                ) : (
                  <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                )}
                <span className="min-w-0">
                  {r.bookId ? (
                    <Link to={`/book/${r.bookId}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                  ) : (
                    <span className="font-medium break-all">{r.name}</span>
                  )}
                  {r.state === 'working' && <span className="text-muted"> · reading…</span>}
                  {r.state === 'added' && <span className="text-muted"> · added</span>}
                  {r.message && <span className="block text-muted">{r.message}</span>}
                </span>
              </li>
            ))}
            {!imports.some((r) => r.state === 'working') && (
              <li>
                <button
                  type="button"
                  onClick={() => setImports([])}
                  className="text-xs text-muted underline"
                >
                  Dismiss
                </button>
              </li>
            )}
          </ul>
        </>
      )}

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
          <Link to="/" className="text-accent underline">
            Find something to read
          </Link>{' '}
          or add an EPUB, PDF, Markdown or text file.
        </p>
      )}
      {titled.length > 0 && books.length === 0 && (
        <p className="mt-8 text-muted">No books match.</p>
      )}

      <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {books.map((b) => {
          const p = progress.get(b.bookId)
          const percent = Math.round((p?.percent ?? 0) * 100)
          const local = isLocalBook(b.bookId)
          const page = pages.get(b.bookId)
          return (
            <li key={b.bookId} className="group relative">
              <Link to={p ? `/read/${b.bookId}` : `/book/${b.bookId}`} className="block">
                <Cover
                  book={{ id: b.bookId, title: b.title, authors: b.authors, cover: b.cover }}
                />
                <h2 className="mt-3 line-clamp-2 text-sm font-medium">{shortTitle(b.title)}</h2>
                <p className="line-clamp-1 text-xs text-muted">
                  {b.authors.map(authorName).join(', ') || 'Anonymous'}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <div
                    className="h-1 flex-1 overflow-hidden rounded-full bg-surface-2"
                    title={`${percent}% read`}
                  >
                    <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
                  </div>
                  {isFinished(b, p) ? (
                    <span className="text-[10px] text-muted uppercase">Done</span>
                  ) : (
                    local && (
                      <span className="text-[10px] text-muted uppercase">
                        {FORMAT_LABELS[b.bookId.split('-')[0]]}
                      </span>
                    )
                  )}
                </div>
              </Link>
              {page && (
                <>
                  <BookFlag
                    id={page.id}
                    title={b.title}
                    best={page.best}
                    className="absolute top-1.5 left-1.5"
                  />
                  <Link
                    to={`/item/${page.id}`}
                    state={{ from: '/files' }}
                    aria-label={`${b.title} in your library`}
                    title="Rating, categories and notes"
                    className="absolute top-10 right-1.5 touch:top-13 grid size-7 place-items-center rounded-full bg-bg/85 text-muted opacity-0 touch:opacity-100 shadow-sm ring-1 ring-border group-hover:opacity-100 hover:text-fg focus-visible:opacity-100"
                  >
                    <Library className="size-3.5" aria-hidden />
                  </Link>
                </>
              )}
              <button
                type="button"
                hidden={!onShelf.has(b.bookId)}
                onClick={() => void removeBook(b)}
                aria-label={local ? `Delete ${b.title}` : `Remove ${b.title} from library`}
                title={local ? 'Delete from this device' : 'Remove from library'}
                className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-bg/85 text-muted opacity-0 touch:opacity-100 shadow-sm ring-1 ring-border group-hover:opacity-100 hover:text-fg focus-visible:opacity-100 [&[hidden]]:hidden"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-bg/80 backdrop-blur-sm">
          <p className="rounded-xl border-2 border-dashed border-accent px-10 py-8 font-serif text-xl">
            Drop EPUBs, PDFs, Markdown or text files to add them
          </p>
        </div>
      )}
    </div>
  )
}
