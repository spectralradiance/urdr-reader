import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, BookOpen, Copy, Link2, Pencil, Trash2 } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { loadManifest } from '../../../books/hosted.ts'
import { ensureReflow, setPdfView } from '../../../books/pdfReflow.ts'
import { isSavedCopy, kindOfCopy, savedCopyName } from '../../../books/saved.ts'
import { MarkdownText } from '../../../features/notes/Markdown.tsx'
import { useTabTitle } from '../../../ui/tabs.ts'
import type { SavedQuote } from '../../library/library.ts'
import { useFields, useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { Quote } from '../../model/types.ts'
import { FieldChips } from '../../ui/FieldPicker.tsx'
import { QuoteForm } from '../item/QuotesEditor.tsx'
import { AttachDialog } from './AttachDialog.tsx'
import { citationOf } from './markdown.ts'

const BUTTON =
  'inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm hover:border-[var(--accent)]'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** One quote, with everything that can be done with it. */
export function QuotePage() {
  const { id = '' } = useParams()
  const library = useLibrary()
  useLibraryVersion()
  const saved = library.savedQuotes().find((s) => s.quote.id === id)
  useTabTitle(saved && `“${saved.quote.text.replace(/\s+/g, ' ').slice(0, 40)}…”`)
  if (!saved)
    return (
      <p className="text-[var(--muted)]">
        That quote isn’t in Urdr.{' '}
        <Link to="/quotes" className="underline">
          Your quotes
        </Link>
      </p>
    )
  // Keyed, so nothing half done carries over to another quote.
  return <QuoteView key={id} saved={saved} />
}

function QuoteView({ saved }: { saved: SavedQuote }) {
  const { quote, owner, item, person } = saved
  const library = useLibrary()
  const fields = useFields()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/quotes'
  const [doing, setDoing] = useState<'edit' | 'attach' | 'delete' | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const authors = item ? library.creditsOf(item).map((c) => c.person) : []
  const said = (e: unknown) => setError(message(e))

  // The citation goes with the words when they're copied.
  const copy = () =>
    navigator.clipboard
      .writeText(
        `“${quote.text}”\n— ${citationOf(
          saved,
          authors.map((a) => a.name),
        )}`,
      )
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }, said)

  const remove = () =>
    library.removeQuote(owner, quote.id).then(() => {
      // An author kept only for this quote goes with it, and so does their page.
      const gone = from.startsWith('/person/') && !library.getPerson(from.split('/')[2])
      return navigate(gone ? '/quotes' : from, { replace: true })
    }, said)

  return (
    <article>
      <Link
        to={from}
        className="mb-4 inline-flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--fg)]"
      >
        <ArrowLeft aria-hidden size={16} />
        {from.startsWith('/quotes') ? 'Your quotes' : 'Back'}
      </Link>
      <h1 className="sr-only">Quote</h1>
      {doing === 'edit' ? (
        <QuoteForm owner={owner} quote={quote} onClose={() => setDoing(null)} />
      ) : (
        <>
          <blockquote className="border-l-2 border-[var(--accent)] pl-4 text-xl leading-relaxed whitespace-pre-wrap">
            {quote.text}
          </blockquote>
          <p className="mt-4">
            {item ? (
              <>
                <Link to={`/item/${item.id}`} state={{ from }} className="underline">
                  {item.title}
                </Link>
                {authors.map((a) => (
                  <span key={a.id} className="text-[var(--muted)]">
                    {' · '}
                    <Link to={`/person/${a.id}`} className="hover:underline">
                      {a.name}
                    </Link>
                  </span>
                ))}
              </>
            ) : (
              <Link to={`/person/${person.id}`} className="underline">
                {person.name}
              </Link>
            )}
          </p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-[var(--muted)]">
            {quote.location && <span>{quote.location}</span>}
            {quote.source && (
              <a href={quote.source.url} target="_blank" rel="noreferrer" className="underline">
                {quote.source.name}
              </a>
            )}
            <FieldChips fields={fields} values={quote.fields} />
          </p>
          {quote.note && <MarkdownText label="Your note" text={quote.note} className="mt-4" />}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {doing === 'delete' ? (
              <>
                <span className="text-sm">Delete this quote?</span>
                <button type="button" className={BUTTON} onClick={() => void remove()}>
                  Delete
                </button>
                <button type="button" className={BUTTON} onClick={() => setDoing(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                {quote.passage && <PassageLink passage={quote.passage} />}
                <button type="button" className={BUTTON} onClick={() => void copy()}>
                  <Copy aria-hidden size={14} />
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button type="button" className={BUTTON} onClick={() => setDoing('edit')}>
                  <Pencil aria-hidden size={14} />
                  Edit
                </button>
                <button type="button" className={BUTTON} onClick={() => setDoing('attach')}>
                  <Link2 aria-hidden size={14} />
                  Attach
                </button>
                <button type="button" className={BUTTON} onClick={() => setDoing('delete')}>
                  <Trash2 aria-hidden size={14} />
                  Delete
                </button>
              </>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm">
          {error}
        </p>
      )}
      {doing === 'attach' && <AttachDialog saved={saved} onClose={() => setDoing(null)} />}
    </article>
  )
}

const isPdf = (id: string) =>
  isSavedCopy(id) ? kindOfCopy(savedCopyName(id)) === 'PDF' : id.startsWith('pdf-')

/** Opens the reader at a quote's line. */
function PassageLink({ passage: p }: { passage: NonNullable<Quote['passage']> }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const to = `/read/${p.bookId}/${p.chapterIndex}`
  const state = { restore: { ...p.start, ...p, percent: 0, updatedAt: 0 } }
  // A PDF's saved lines are in its text view, which it may not be open in.
  const openPdf = async (e: MouseEvent) => {
    e.preventDefault()
    try {
      // A saved copy may have changed, or not been opened on this computer.
      await loadManifest(p.bookId)
      await ensureReflow(p.bookId)
      await setPdfView(p.bookId, 'reflow')
      queryClient.removeQueries({ queryKey: ['manifest', p.bookId] })
      void navigate(to, { state })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }
  return (
    <>
      <Link
        to={to}
        state={state}
        onClick={isPdf(p.bookId) ? (e) => void openPdf(e) : undefined}
        className={BUTTON}
      >
        <BookOpen aria-hidden size={14} />
        Go to passage
      </Link>
      {error && (
        <span role="alert" className="text-sm">
          {error}
        </span>
      )}
    </>
  )
}
