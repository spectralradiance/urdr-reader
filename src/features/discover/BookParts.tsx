import { useLiveQuery } from 'dexie-react-hooks'
import { Download, ExternalLink, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useLicense, useManifest } from '../../books/hosted.ts'
import { deleteLocalBook, isFileSource, isLocalBook } from '../../books/local.ts'
import { reflowManifest } from '../../books/pdfReflow.ts'
import type { BookManifest, FileSource } from '../../books/types.ts'
import { db } from '../../db/db.ts'
import { inDesktopApp } from '../../fylgja/storage/folderFileStore.ts'
import { useBookSync, useBookSyncState } from '../../fylgja/sync/SyncContext.tsx'
import { useEditions } from '../../fylgja/library/editions.ts'
import { readingTime } from '../../lib/format.ts'
import { DOMPurify } from '../../lib/sanitize.ts'
import { downloadOriginal, formatBytes } from '../files/localBooks.ts'
import { TocList } from '../reader/TocList.tsx'

/** Chapters shown before “Show all”, so the rest of the page isn't far below. */
const SOME = 12

const HEADING = 'font-medium'
const BUTTON =
  'inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:border-accent'

/** What the reader knows of a book, or undefined while it isn't on this device. */
export function useReadable(id: string | undefined): BookManifest | undefined {
  const here = useLiveQuery(
    async () => Boolean(id) && (!isLocalBook(id!) || Boolean(await db.localBooks.get(id!))),
    [id],
  )
  const { data } = useManifest(here ? id : undefined)
  return here ? data : undefined
}

/** How long it is, in pages or in time. */
export const bookLength = (book: BookManifest) =>
  book.pdf
    ? `${book.pdf.pages.toLocaleString()} pages`
    : `${book.chapters.length} ${book.chapters.length === 1 ? 'chapter' : 'chapters'} · about ${readingTime(book.totalWords)}`

/** The chapters, each opening in the reader. Nothing for a book that lists none. */
export function Contents({ book }: { book: BookManifest }) {
  const position = useLiveQuery(
    async () => (await db.bookmarks.get(book.id)) ?? (await db.positions.get(book.id)),
    [book.id],
  )
  if (!book.toc.length) return null
  // A PDF read as text links to its text chapters; as pages, to its pages.
  const shown =
    book.pdf && book.reflow && book.pdfView === 'reflow'
      ? reflowManifest({ ...book, reflow: book.reflow })
      : book
  return (
    <section aria-labelledby="contents">
      <h2 id="contents" className={HEADING}>
        Contents
        <span className="ml-2 text-sm font-normal text-muted">{bookLength(book)}</span>
      </h2>
      <div className="mt-2 rounded-lg border border-border bg-surface p-2">
        <TocList
          book={shown}
          limit={SOME}
          currentChapter={position?.chapterIndex}
          linkTo={(e) => `/read/${book.id}/${e.chapterIndex}${e.anchor ? `#${e.anchor}` : ''}`}
        />
      </div>
    </section>
  )
}

/** Where the text comes from: the user's own file, which can be had back, or Project Gutenberg. */
export function BookSource({ book, onDeleted }: { book: BookManifest; onDeleted?: () => void }) {
  return (
    <section aria-labelledby="source" className="text-sm">
      {isFileSource(book.source) ? (
        <YourFile book={book} source={book.source} onDeleted={onDeleted} />
      ) : (
        <Gutenberg book={book} />
      )}
      {book.subjects.length > 0 && (
        <p className="mt-2 text-muted">
          Subjects:{' '}
          {[...new Set(book.subjects.map((s) => s.replace(/ -- .*/, '')))].slice(0, 8).join(', ')}
        </p>
      )}
    </section>
  )
}

function YourFile({
  book,
  source,
  onDeleted,
}: {
  book: BookManifest
  source: FileSource
  onDeleted?: () => void
}) {
  const books = useBookSync()
  // Kept elsewhere too, so here it's only a download.
  const elsewhere = useBookSyncState().stored.has(book.id) && !inDesktopApp()
  const [problem, setProblem] = useState<string | null>(null)
  const clear = async () => {
    try {
      if (await books.clear([book.id])) onDeleted?.()
      else setProblem('No other copy was found, so it stays here.')
    } catch {
      setProblem('It stays for now: Urdr couldn’t check that there’s another copy.')
    }
  }
  const remove = async () => {
    if (
      !window.confirm(
        `Delete the file of “${book.title}” from this device? Its page in your catalogue and your quotes are kept, and so are copies on your other devices.`,
      )
    )
      return
    await deleteLocalBook(book.id)
    onDeleted?.()
  }
  return (
    <>
      <h2 id="source" className={`${HEADING} text-base`}>
        Your file
      </h2>
      <p className="mt-1.5 break-words text-muted">{source.fileName}</p>
      <p className="mt-0.5 text-muted">
        {source.name} · {formatBytes(source.size)} · added {source.imported}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void downloadOriginal(book.id, source.fileName)}
          className={BUTTON}
        >
          <Download className="size-3.5" aria-hidden /> Download
        </button>
        <button
          type="button"
          onClick={() => void (elsewhere ? clear() : remove())}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-muted hover:text-fg"
        >
          <Trash2 className="size-3.5" aria-hidden />{' '}
          {elsewhere ? 'Remove from this device' : 'Delete file'}
        </button>
        {problem && <span role="alert">{problem}</span>}
      </div>
    </>
  )
}

function Gutenberg({ book }: { book: BookManifest }) {
  const [showLicense, setShowLicense] = useState(false)
  const license = useLicense(book.id, showLicense && book.hasLicense)
  if (book.source.name !== 'Project Gutenberg') return null
  return (
    <>
      <h2 id="source" className={`${HEADING} text-base`}>
        Where it’s from
      </h2>
      <p className="mt-1.5 text-muted">
        {book.source.name} eBook #{book.source.ebookNo}. Public domain in the USA. Prepared for Urdr
        on {book.source.processed}.
      </p>
      <a
        href={book.source.url}
        target="_blank"
        rel="noreferrer"
        className="mt-3 inline-flex items-center gap-1 underline"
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
    </>
  )
}

/** The user's other editions of a free book. */
export function OtherEditions({ bookId }: { bookId: string }) {
  const { pathname } = useLocation()
  const others = useEditions().othersOf.get(bookId)
  if (!others) return null
  return (
    <p className="mt-3 text-sm text-muted">
      You also have:{' '}
      {others.map((o, i) => (
        <span key={o.id}>
          {i > 0 && ', '}
          <Link to={`/item/${o.id}`} state={{ from: pathname }} className="text-fg underline">
            {[o.title, o.people.join(', ')].filter(Boolean).join(' by ')}
          </Link>
        </span>
      ))}
    </p>
  )
}
