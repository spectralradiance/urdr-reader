import { useLiveQuery } from 'dexie-react-hooks'
import { BookmarkPlus, Play } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { useManifest } from '../../books/hosted.ts'
import { isFileSource } from '../../books/local.ts'
import type { BookManifest } from '../../books/types.ts'
import { db } from '../../db/db.ts'
import { useLibrary, useLibraryVersion } from '../../fylgja/library/LibraryContext.tsx'
import { authorName, shortTitle, subtitle } from '../../lib/format.ts'
import { ErrorNote, Spinner } from '../../ui/AppShell.tsx'
import { Cover } from '../../ui/Cover.tsx'
import { useTabTitle } from '../../ui/tabs.ts'
import { bookLength, BookSource, Contents, OtherEditions } from './BookParts.tsx'

/**
 * A book by the reader's ID. One in the library has its page there, so this is only for a free
 * book that hasn't been opened yet, or a file whose page was removed.
 */
export function BookPage() {
  const { id = '' } = useParams()
  const { state } = useLocation()
  useLibraryVersion()
  const item = useLibrary().readable().get(id)
  if (item) return <Navigate to={`/item/${item.id}`} state={state} replace />
  return <NotInLibrary id={id} />
}

function NotInLibrary({ id }: { id: string }) {
  const navigate = useNavigate()
  const library = useLibrary()
  const manifest = useManifest(id)
  useTabTitle(manifest.data && shortTitle(manifest.data.title))
  const bookmark = useLiveQuery(() => db.bookmarks.get(id), [id])

  if (manifest.isLoading) return <Spinner />
  if (manifest.error || !manifest.data)
    return <ErrorNote error={manifest.error ?? 'Book not found'} />
  const book = manifest.data
  const sub = subtitle(book.title)

  /** Its page there takes the place of this one. */
  const save = async (b: BookManifest) => {
    if (!isFileSource(b.source) && !(await db.shelf.get(b.id)))
      await db.shelf.put({
        bookId: b.id,
        title: b.title,
        authors: b.authors,
        cover: b.cover,
        addedAt: Date.now(),
      })
    await library.linkReadable({
      bookId: b.id,
      title: shortTitle(b.title),
      authors: b.authors.map(authorName),
    })
  }

  return (
    <article className="mx-auto max-w-3xl px-4 py-8">
      <header className="grid grid-cols-[auto_1fr] gap-x-4 sm:gap-x-6">
        <div className="w-36 sm:w-64">
          <Cover book={book} />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">{shortTitle(book.title)}</h1>
          {sub && <p className="text-muted">{sub}</p>}
          <p className="mt-1 text-sm">{book.authors.map(authorName).join(', ') || 'Anonymous'}</p>
          <p className="mt-1 text-sm text-muted">{bookLength(book)}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to={`/read/${book.id}`}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg"
            >
              <Play className="size-3.5" aria-hidden />
              {bookmark ? 'Continue' : 'Start reading'}
            </Link>
            <button
              type="button"
              onClick={() => void save(book)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:border-accent"
            >
              <BookmarkPlus className="size-3.5" aria-hidden />
              Add to your catalogue
            </button>
          </div>
          <OtherEditions bookId={book.id} />
        </div>
      </header>
      <div className="mt-8 space-y-8">
        <Contents book={book} />
        <BookSource book={book} onDeleted={() => void navigate('/files')} />
      </div>
    </article>
  )
}
