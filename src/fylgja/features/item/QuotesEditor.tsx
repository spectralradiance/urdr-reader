import { BookOpen, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { citationOf } from '../quotes/markdown.ts'
import { useFields, useLibrary } from '../../library/LibraryContext.tsx'
import type { FieldValues, Item, Quote } from '../../model/types.ts'
import { FieldChips, FieldPicker } from '../../ui/FieldPicker.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

export function QuotesEditor({ item }: { item: Item }) {
  const [editing, setEditing] = useState<string | null>(null)
  const quotes = item.quotes ?? []
  const library = useLibrary()
  const names = library.creditsOf(item).map((c) => c.person.name)
  return (
    <section className="mt-8" aria-labelledby="quotes-heading">
      <div className="flex items-center justify-between">
        <h2 id="quotes-heading" className="font-medium">
          Quotes{quotes.length > 0 && ` (${quotes.length})`}
        </h2>
        {editing !== 'new' && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="inline-flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--fg)]"
          >
            <Plus aria-hidden size={16} />
            Add a quote
          </button>
        )}
      </div>
      {editing === 'new' && <QuoteForm item={item} onClose={() => setEditing(null)} />}
      <ul className="mt-3 space-y-5">
        {quotes.map((q) => (
          <li key={q.id}>
            {editing === q.id ? (
              <QuoteForm item={item} quote={q} onClose={() => setEditing(null)} />
            ) : (
              <QuoteView
                item={item}
                quote={q}
                citation={citationOf(item, q, names)}
                onEdit={() => setEditing(q.id)}
              />
            )}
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
        <FieldChips fields={fields} values={quote.fields} />
      </p>
    </>
  )
}

/** A quote that can be edited, copied, deleted or found again in the reader. */
export function QuoteCard(props: { item: Item; quote: Quote; citation: string }) {
  const [editing, setEditing] = useState(false)
  const { item, quote, citation } = props
  return editing ? (
    <QuoteForm item={item} quote={quote} onClose={() => setEditing(false)} />
  ) : (
    <QuoteView item={item} quote={quote} citation={citation} onEdit={() => setEditing(true)} />
  )
}

function QuoteView({
  item,
  quote,
  citation,
  onEdit,
}: {
  item: Item
  quote: Quote
  /** Added to the words when they're copied. */
  citation: string
  onEdit: () => void
}) {
  const library = useLibrary()
  const [confirming, setConfirming] = useState(false)
  const [copied, setCopied] = useState(false)
  const p = quote.passage
  return (
    <div>
      <QuoteBody quote={quote} />
      <div className="mt-1.5 flex items-center gap-3 text-xs text-[var(--muted)]">
        {confirming ? (
          <>
            <span>Delete this quote?</span>
            <button
              type="button"
              className="underline"
              onClick={() => void library.removeQuote(item.id, quote.id)}
            >
              Delete
            </button>
            <button type="button" className="underline" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            {p && (
              <Link
                to={`/read/${p.bookId}/${p.chapterIndex}`}
                state={{ restore: { ...p.start, ...p, percent: 0, updatedAt: 0 } }}
                className="inline-flex items-center gap-1"
              >
                <BookOpen aria-hidden size={12} />
                Go to passage
              </Link>
            )}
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
              onClick={() => setConfirming(true)}
            >
              <Trash2 aria-hidden size={12} />
              Delete
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function QuoteForm({ item, quote, onClose }: { item: Item; quote?: Quote; onClose: () => void }) {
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
      await library.saveQuote(item.id, { id: quote?.id, text, location, note, fields: values })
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
