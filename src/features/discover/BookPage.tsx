import { DOMPurify } from '../../lib/sanitize.ts'
import { useLiveQuery } from 'dexie-react-hooks'
import { useQueryClient } from '@tanstack/react-query'
import {
  BookmarkPlus,
  Check,
  Download,
  ExternalLink,
  Library as LibraryIcon,
  Pencil,
  Play,
  Quote,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLicense, useManifest } from '../../books/hosted.ts'
import { useTabTitle } from '../../ui/tabs.ts'
import { deleteLocalBook, isFileSource, updateLocalBook } from '../../books/local.ts'
import { reflowManifest } from '../../books/pdfReflow.ts'
import type { BookManifest, FileSource } from '../../books/types.ts'
import { downloadOriginal, formatBytes } from '../files/localBooks.ts'
import { db } from '../../db/db.ts'
import { authorName, readingTime, shortTitle, subtitle } from '../../lib/format.ts'
import { Cover } from '../../ui/Cover.tsx'
import { ErrorNote, Spinner } from '../../ui/AppShell.tsx'
import { useEditions } from '../../fylgja/library/editions.ts'
import { useLibrary, useLibraryVersion } from '../../fylgja/library/LibraryContext.tsx'
import { TocList } from '../reader/TocList.tsx'

export function BookPage() {
  const { id } = useParams()
  const manifest = useManifest(id)
  useTabTitle(manifest.data && shortTitle(manifest.data.title))
  const position = useLiveQuery(() => (id ? db.positions.get(id) : undefined), [id])
  const onShelf = useLiveQuery(() => (id ? db.shelf.get(id) : undefined), [id])
  const quoteCount = useLiveQuery(
    () => (id ? db.quotes.where('bookId').equals(id).count() : 0),
    [id],
  )

  const library = useLibrary()
  useLibraryVersion()
  const item = id ? library.readable().get(id) : undefined
  const others = useEditions().othersOf.get(id ?? '')

  if (manifest.isLoading) return <Spinner />
  if (manifest.error || !manifest.data)
    return <ErrorNote error={manifest.error ?? 'Book not found'} />
  const book = manifest.data
  // A PDF read as text links to its text chapters; as pages, to its pages.
  const tocBook =
    book.pdf && book.reflow && book.pdfView === 'reflow'
      ? reflowManifest({ ...book, reflow: book.reflow })
      : book
  const sub = subtitle(book.title)

  const toggleShelf = () =>
    onShelf
      ? db.shelf.delete(book.id)
      : db.shelf.put({
          bookId: book.id,
          title: book.title,
          authors: book.authors,
          cover: book.cover,
          addedAt: Date.now(),
        })

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="grid gap-10 md:grid-cols-[220px_1fr]">
        <div className="mx-auto w-44 md:w-full">
          <Cover book={book} />
        </div>

        <div>
          <h1 className="font-serif text-3xl leading-tight font-semibold sm:text-4xl">
            {shortTitle(book.title)}
          </h1>
          {sub && <p className="mt-2 font-serif text-lg text-muted italic">{sub}</p>}
          <p className="mt-3 text-fg">{book.authors.map(authorName).join(', ') || 'Anonymous'}</p>
          <p className="mt-1 text-sm text-muted">
            {book.pdf ? (
              `PDF · ${book.pdf.pages.toLocaleString()} pages`
            ) : (
              <>
                {book.chapters.length} chapters · about {readingTime(book.totalWords)} ·{' '}
                {book.totalWords.toLocaleString()} words
              </>
            )}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to={`/read/${book.id}`}
              className="inline-flex items-center gap-2 rounded-full bg-accent px-6 py-2.5 font-medium text-accent-fg hover:opacity-90"
            >
              <Play className="size-4" aria-hidden />
              {position ? `Continue · ${Math.round(position.percent * 100)}%` : 'Start reading'}
            </Link>
            {!isFileSource(book.source) && (
              <button
                type="button"
                onClick={toggleShelf}
                className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2.5 text-sm hover:bg-surface-2"
              >
                {onShelf ? (
                  <Check className="size-4" aria-hidden />
                ) : (
                  <BookmarkPlus className="size-4" aria-hidden />
                )}
                {onShelf ? 'Saved' : 'Save to library'}
              </button>
            )}
            {item && (
              <Link
                to={`/item/${item.id}`}
                state={{ from: `/book/${book.id}` }}
                className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2.5 text-sm hover:bg-surface-2"
              >
                <LibraryIcon className="size-4" aria-hidden />
                Rating, review and notes
              </Link>
            )}
            {quoteCount ? (
              <Link
                to={`/quotes?book=${book.id}`}
                className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2.5 text-sm hover:bg-surface-2"
              >
                <Quote className="size-4" aria-hidden />
                {quoteCount} saved {quoteCount === 1 ? 'quote' : 'quotes'}
              </Link>
            ) : null}
          </div>

          {others && (
            <p className="mt-4 text-sm text-muted">
              You also have:{' '}
              {others.map((o, i) => (
                <span key={o.id}>
                  {i > 0 && ', '}
                  <Link
                    to={`/item/${o.id}`}
                    state={{ from: `/book/${book.id}` }}
                    className="text-fg underline"
                  >
                    {o.title}
                  </Link>
                </span>
              ))}
            </p>
          )}

          {book.subjects.length > 0 && (
            <ul className="mt-6 flex flex-wrap gap-2">
              {book.subjects.slice(0, 8).map((s) => (
                <li key={s} className="rounded-full bg-surface-2 px-3 py-1 text-xs text-muted">
                  {s.replace(/ -- .*/, '')}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_340px]">
            <section>
              <h2 className="mb-3 font-serif text-xl">Contents</h2>
              {book.toc.length === 0 && (
                <p className="text-sm text-muted">
                  This {book.pdf ? 'PDF has no bookmarks' : 'book has no contents list'}.
                </p>
              )}
              {book.toc.length > 0 && (
                <div className="rounded-lg border border-border bg-surface p-2">
                  <TocList
                    book={tocBook}
                    currentChapter={position?.chapterIndex}
                    linkTo={(e) =>
                      `/read/${book.id}/${e.chapterIndex}${e.anchor ? `#${e.anchor}` : ''}`
                    }
                  />
                </div>
              )}
            </section>

            <aside className="space-y-8">
              {isFileSource(book.source) ? (
                <LocalSource book={book} source={book.source} />
              ) : (
                <Citation book={book} />
              )}
            </aside>
          </div>
        </div>
      </div>
    </div>
  )
}

/** An EPUB the reader imported: where it came from, and getting it back out. */
/** Fix the title and authors of an imported book, which files often get wrong. */
function EditDetails({ book, onDone }: { book: BookManifest; onDone: () => void }) {
  const queryClient = useQueryClient()
  const save = async (form: FormData) => {
    const title = String(form.get('title') ?? '').trim()
    const authors = String(form.get('authors') ?? '')
      .split(';')
      .map((a) => a.trim())
      .filter(Boolean)
    if (!title) return
    await updateLocalBook(book.id, { title, authors })
    await queryClient.invalidateQueries({ queryKey: ['manifest', book.id] })
    onDone()
  }
  return (
    <form action={(form) => void save(form)} className="mt-4 space-y-3 border-t border-border pt-4">
      <label className="block">
        <span className="text-xs text-muted">Title</span>
        <input
          name="title"
          defaultValue={book.title}
          required
          className="mt-1 w-full rounded-md border border-border bg-bg px-2 py-1.5"
        />
      </label>
      <label className="block">
        <span className="text-xs text-muted">Authors, separated by semicolons</span>
        <input
          name="authors"
          defaultValue={book.authors.join('; ')}
          className="mt-1 w-full rounded-md border border-border bg-bg px-2 py-1.5"
        />
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          className="rounded-full bg-accent px-4 py-1.5 font-medium text-accent-fg hover:opacity-90"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-full px-3 py-1.5 text-muted hover:text-fg"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

function LocalSource({ book, source }: { book: BookManifest; source: FileSource }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const remove = async () => {
    if (
      !window.confirm(
        `Delete “${book.title}” from this device? Saved quotes are kept, and so are copies on your other devices.`,
      )
    )
      return
    await deleteLocalBook(book.id)
    navigate('/files')
  }
  return (
    <section className="rounded-lg border border-border p-4 text-sm">
      <h2 className="font-medium">Your {source.name}</h2>
      <p className="mt-2 break-all text-muted">{source.fileName}</p>
      <p className="mt-1 text-muted">
        {formatBytes(source.size)} · imported {source.imported}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void downloadOriginal(book.id, source.fileName)}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 hover:bg-surface-2"
        >
          <Download className="size-3.5" aria-hidden /> Download
        </button>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          aria-expanded={editing}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 hover:bg-surface-2"
        >
          <Pencil className="size-3.5" aria-hidden /> Edit details
        </button>
        <button
          type="button"
          onClick={() => void remove()}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-red-600 hover:bg-surface-2 dark:text-red-400"
        >
          <Trash2 className="size-3.5" aria-hidden /> Delete
        </button>
      </div>
      {editing && <EditDetails book={book} onDone={() => setEditing(false)} />}
    </section>
  )
}

function Citation({ book }: { book: BookManifest }) {
  const [showLicense, setShowLicense] = useState(false)
  const license = useLicense(book.id, showLicense && book.hasLicense)
  if (book.source.name !== 'Project Gutenberg') return null
  return (
    <section className="rounded-lg border border-border p-4 text-sm">
      <h2 className="font-medium">Source</h2>
      <p className="mt-2 text-muted">
        {book.source.name} eBook #{book.source.ebookNo}. Public domain in the USA. Prepared for Urdr
        on {book.source.processed}.
      </p>
      <a
        href={book.source.url}
        target="_blank"
        rel="noreferrer"
        className="mt-3 inline-flex items-center gap-1 text-accent underline"
      >
        View on Project Gutenberg <ExternalLink className="size-3" aria-hidden />
      </a>
      {book.hasLicense && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowLicense((v) => !v)}
            className="text-muted underline"
          >
            {showLicense ? 'Hide' : 'Show'} the Project Gutenberg license
          </button>
          {showLicense && license.data && (
            <div
              className="prose prose-sm mt-3 max-h-80 overflow-y-auto text-muted dark:prose-invert"
              dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(license.data) }}
            />
          )}
        </div>
      )}
    </section>
  )
}
