import { ChevronRight, Plus, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { MarkdownField, MarkdownText } from '../../../features/notes/Markdown.tsx'
import { useFields, useLibrary } from '../../library/LibraryContext.tsx'
import type { FieldValues, Item, Person, Quote, QuoteOwner } from '../../model/types.ts'
import { FieldChips, FieldPicker } from '../../ui/FieldPicker.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

/** The quotes kept with one book or person. */
export function QuotesEditor({ of }: { of: Item | Person }) {
  const [adding, setAdding] = useState(false)
  const quotes = of.quotes ?? []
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
            <QuoteBody quote={q} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A quote's words, where it's from, the user's note and its field choices, with a way to its page. */
export function QuoteBody({ quote }: { quote: Quote }) {
  const fields = useFields()
  const { pathname, search } = useLocation()
  const page = { to: `/quotes/${quote.id}`, state: { from: pathname + search } }
  return (
    <>
      <blockquote className="border-l-2 border-[var(--accent)] pl-3 whitespace-pre-wrap">
        <Link {...page} className="hover:text-[var(--accent)]">
          {quote.text}
        </Link>
      </blockquote>
      {quote.note && (
        <MarkdownText label="Your note" text={quote.note} className="mt-1.5 text-sm" />
      )}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--muted)]">
        {quote.location && <span>{quote.location}</span>}
        <FieldChips fields={fields} values={quote.fields} />
        <Link
          {...page}
          aria-label={`Details: ${quote.text.slice(0, 60)}`}
          className="inline-flex items-center hover:text-[var(--fg)] touch:py-2.5 touch:pr-4"
        >
          Details
          <ChevronRight aria-hidden size={12} />
        </Link>
      </p>
    </>
  )
}

/** The form for a new quote, or for changing one. */
export function QuoteForm({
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
      <div className="grid gap-1">
        <span aria-hidden>Your note</span>
        <MarkdownField label="Your note" value={note} onChange={setNote} className="min-h-16" />
      </div>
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
