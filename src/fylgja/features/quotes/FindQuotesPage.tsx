import { useQuery } from '@tanstack/react-query'
import { Check, Plus, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { wikiquote, type FoundQuote, type Standing } from '../../sources/wikiquote.ts'
import { fieldClass } from '../../ui/controls.tsx'
import { AttachDialog } from './AttachDialog.tsx'
import { QuoteTabs } from './QuoteTabs.tsx'

const PAGE = 30

/** Said of a quote whose source is in doubt. */
const DOUBT: Record<Standing, string | null> = {
  sourced: null,
  attributed: 'Attributed, with no source',
  disputed: 'Disputed',
  misattributed: 'Misattributed: not their words',
  about: null,
}

/** Searches Wikiquote by words, author or title, to save what's found. */
export function FindQuotesPage() {
  const library = useLibrary()
  useLibraryVersion()
  const [params, setParams] = useSearchParams()
  const q = params.get('q')?.trim() ?? ''
  const results = useQuery({
    queryKey: ['wikiquote', q],
    queryFn: ({ signal }) => wikiquote.find(q, signal),
    enabled: q !== '',
    retry: 1,
  })
  const kept = new Set(library.savedQuotes().map((s) => s.quote.text))

  return (
    <div>
      <QuoteTabs />
      <SearchForm key={q} q={q} onSearch={(next) => setParams(next ? { q: next } : {})} />
      {!q && (
        <p className="mt-4 text-sm text-[var(--muted)]">
          Searches Wikiquote. Try an author, a book’s title, or some words you remember. What you
          save can be kept with an author, a book, or a line in a book you have here.
        </p>
      )}
      <div aria-live="polite" className="mt-3 text-sm text-[var(--muted)]">
        {results.isLoading && 'Searching…'}
        {results.error && `The search didn’t work: ${results.error.message}`}
        {results.data &&
          (results.data.length === 0
            ? 'Nothing found. Fewer words, or the author’s name, may help.'
            : `${results.data.length} ${results.data.length === 1 ? 'quote' : 'quotes'}`)}
      </div>
      {results.data && <Results key={`results-${q}`} found={results.data} kept={kept} />}
    </div>
  )
}

function SearchForm({ q, onSearch }: { q: string; onSearch: (q: string) => void }) {
  const [draft, setDraft] = useState(q)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSearch(draft.trim())
  }
  return (
    <form onSubmit={submit} role="search" className="flex gap-2">
      <input
        type="search"
        aria-label="Search for quotes"
        placeholder="An author, a title, or words you remember"
        value={draft}
        autoComplete="off"
        onChange={(e) => setDraft(e.target.value)}
        className={`${fieldClass} min-w-0 flex-1`}
      />
      <button
        type="submit"
        className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)]"
      >
        <Search aria-hidden size={16} />
        Search
      </button>
    </form>
  )
}

function Results({ found, kept }: { found: FoundQuote[]; kept: ReadonlySet<string> }) {
  const [count, setCount] = useState(PAGE)
  const [saving, setSaving] = useState<FoundQuote | null>(null)
  return (
    <>
      <ul className="mt-4 space-y-6">
        {found.slice(0, count).map((f) => (
          <li key={f.text}>
            <blockquote className="border-l-2 border-[var(--accent)] pl-3 whitespace-pre-wrap">
              {f.text}
            </blockquote>
            {f.original && (
              <p className="mt-1.5 text-sm whitespace-pre-wrap text-[var(--muted)] italic">
                {f.original}
              </p>
            )}
            {DOUBT[f.standing] && (
              <p className="mt-1.5 text-xs font-medium text-[var(--accent)]">{DOUBT[f.standing]}</p>
            )}
            <p className="mt-1.5 text-xs whitespace-pre-wrap text-[var(--muted)]">
              {[
                f.standing === 'about' ? `About ${f.page}` : (f.speaker ?? f.page),
                ...f.headings.filter((h) => h.length > 1 && f.standing !== 'about'),
                f.source,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div className="mt-1.5 flex items-center gap-4 text-sm">
              <button
                type="button"
                onClick={() => setSaving(f)}
                className="inline-flex items-center gap-1 hover:underline"
              >
                {kept.has(f.text) ? (
                  <>
                    <Check aria-hidden size={14} />
                    Saved
                  </>
                ) : (
                  <>
                    <Plus aria-hidden size={14} />
                    Save
                  </>
                )}
              </button>
              <a
                href={f.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[var(--muted)] underline"
              >
                Wikiquote
              </a>
            </div>
          </li>
        ))}
      </ul>
      {found.length > count && (
        <button
          type="button"
          onClick={() => setCount(count + PAGE)}
          className="mt-6 rounded-md border border-[var(--border)] px-4 py-2 text-sm hover:border-[var(--accent)]"
        >
          Show more
        </button>
      )}
      {saving && <AttachDialog found={saving} onClose={() => setSaving(null)} />}
    </>
  )
}
