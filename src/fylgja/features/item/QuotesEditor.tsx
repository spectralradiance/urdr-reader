import { useQueryClient } from '@tanstack/react-query'
import { BookOpen, Copy, Link2, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState, type FormEvent, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ensureReflow, setPdfView } from '../../../books/pdfReflow.ts'
import { citationOf } from '../quotes/markdown.ts'
import { AttachDialog } from '../quotes/AttachDialog.tsx'
import type { SavedQuote } from '../../library/library.ts'
import { useFields, useLibrary } from '../../library/LibraryContext.tsx'
import type { FieldValues, Item, Person, Quote, QuoteOwner } from '../../model/types.ts'
import { FieldChips, FieldPicker } from '../../ui/FieldPicker.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

/** The quotes kept with one book or person. */
export function QuotesEditor({ of }: { of: Item | Person }) {
  const [adding, setAdding] = useState(false)
  const quotes = of.quotes ?? []
  const saved = (quote: Quote): SavedQuote =>
    'credits' in of
      ? { item: of, quote, owner: { kind: 'item', id: of.id } }
      : { person: of, quote, owner: { kind: 'person', id: of.id } }
  const name = 'credits' in of ? of.title.split(':')[0]! : of.name
  const button = 'inline-flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--fg)]'
  return (
    <section className="mt-8" aria-labelledby="quotes-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="quotes-heading" className="font-medium">
          Quotes{quotes.length > 0 && ` (${quotes.length})`}
        </h2>
        <span className="flex gap-4">
          <Link to={`/quotes/find?q=${encodeURIComponent(name)}`} className={button}>
            <Search aria-hidden size={14} />
            Find quotes
          </Link>
          {!adding && (
            <button type="button" onClick={() => setAdding(true)} className={button}>
              <Plus aria-hidden size={16} />
              Add a quote
            </button>
          )}
        </span>
      </div>
      {adding && (
        <QuoteForm
          owner={{ kind: 'credits' in of ? 'item' : 'person', id: of.id }}
          onClose={() => setAdding(false)}
        />
      )}
      <ul className="mt-3 space-y-5">
        {quotes.map((q) => (
          <li key={q.id}>
            <QuoteCard saved={saved(q)} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A quote's words, where it's from, the user's note and its field choices. */
export function QuoteBody({ quote }: { quote: Quote }) {
  const fields = useFields()
  return (
    <>
      <blockquote className="border-l-2 border-[var(--accent)] pl-3 whitespace-pre-wrap">
        {quote.text}
      </blockquote>
      {quote.note && <p className="mt-1.5 text-sm whitespace-pre-wrap">{quote.note}</p>}
      <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]">
        {quote.location && <span>{quote.location}</span>}
        {quote.source && (
          <a href={quote.source.url} target="_blank" rel="noreferrer" className="underline">
            {quote.source.name}
          </a>
        )}
        <FieldChips fields={fields} values={quote.fields} />
      </p>
    </>
  )
}

/** A quote that can be edited, copied, deleted or found again in the reader. */
export function QuoteCard({ saved }: { saved: SavedQuote }) {
  const [editing, setEditing] = useState(false)
  return editing ? (
    <QuoteForm owner={saved.owner} quote={saved.quote} onClose={() => setEditing(false)} />
  ) : (
    <QuoteView saved={saved} onEdit={() => setEditing(true)} />
  )
}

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
        onClick={p.bookId.startsWith('pdf-') ? (e) => void openPdf(e) : undefined}
        className="inline-flex items-center gap-1"
      >
        <BookOpen aria-hidden size={12} />
        Go to passage
      </Link>
      {error && <span role="alert">{error}</span>}
    </>
  )
}

function QuoteView({ saved, onEdit }: { saved: SavedQuote; onEdit: () => void }) {
  const { quote, owner, item } = saved
  const library = useLibrary()
  const [confirming, setConfirming] = useState(false)
  const [copied, setCopied] = useState(false)
  const [attaching, setAttaching] = useState(false)
  // What's added to the words when they're copied.
  const citation = citationOf(saved, item ? library.creditsOf(item).map((c) => c.person.name) : [])
  return (
    <div>
      <QuoteBody quote={quote} />
      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
        {confirming ? (
          <>
            <span>Delete this quote?</span>
            <button
              type="button"
              className="underline"
              onClick={() => void library.removeQuote(owner, quote.id)}
            >
              Delete
            </button>
            <button type="button" className="underline" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            {quote.passage && <PassageLink passage={quote.passage} />}
            <button
              type="button"
              className="inline-flex items-center gap-1"
              onClick={() =>
                void navigator.clipboard.writeText(`“${quote.text}”\n— ${citation}`).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                })
              }
            >
              <Copy aria-hidden size={12} />
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button type="button" className="inline-flex items-center gap-1" onClick={onEdit}>
              <Pencil aria-hidden size={12} />
              Edit
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1"
              onClick={() => setAttaching(true)}
            >
              <Link2 aria-hidden size={12} />
              Attach
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1"
              onClick={() => setConfirming(true)}
            >
              <Trash2 aria-hidden size={12} />
              Delete
            </button>
          </>
        )}
      </div>
      {attaching && <AttachDialog saved={saved} onClose={() => setAttaching(false)} />}
    </div>
  )
}

function QuoteForm({
  owner,
  quote,
  onClose,
}: {
  owner: QuoteOwner
  quote?: Quote
  onClose: () => void
}) {
  const library = useLibrary()
  const fields = useFields()
  const [text, setText] = useState(quote?.text ?? '')
  const [location, setLocation] = useState(quote?.location ?? '')
  const [note, setNote] = useState(quote?.note ?? '')
  const [values, setValues] = useState<FieldValues>(quote?.fields ?? {})
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await library.saveQuote(owner, { id: quote?.id, text, location, note, fields: values })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="mt-3 grid gap-3 rounded-md border border-[var(--border)] p-3 text-sm"
    >
      <label className="grid gap-1">
        Quote
        <textarea
          ref={focusOnMount}
          required
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={fieldClass}
        />
      </label>
      <label className="grid gap-1">
        Page or place
        <input
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          className={`${fieldClass} w-48`}
          placeholder="p. 42"
        />
      </label>
      <label className="grid gap-1">
        Your note
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={fieldClass}
        />
      </label>
      {fields.map((f) => (
        <div key={f.id} role="group" aria-label={f.name}>
          <p className="mb-1">{f.name}</p>
          <FieldPicker
            field={f}
            values={values[f.id] ?? []}
            onChange={(next) => setValues((v) => ({ ...v, [f.id]: next }))}
          />
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-3">
        <button
          type="submit"
          className="rounded-md bg-[var(--accent)] px-4 py-1.5 font-medium text-[var(--accent-fg)]"
        >
          Save quote
        </button>
        <button type="button" className="underline" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  )
}
