import { Download, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { SavedQuote } from '../../library/library.ts'
import { useFields, useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { ANY_OPTION } from '../../library/sqlIndex.ts'
import { FieldFilters, fieldFilter } from '../../ui/FieldFilters.tsx'
import { fieldClass } from '../../ui/controls.tsx'
import { QuoteBody } from '../item/QuotesEditor.tsx'
import { toMarkdown } from './markdown.ts'
import { QuoteTabs } from './QuoteTabs.tsx'

/** Every quote in the library, to search or narrow by the user's own fields. */
export function QuotesPage() {
  const library = useLibrary()
  useLibraryVersion()
  const fields = useFields()
  const [params, setParams] = useSearchParams()
  /** On touch screens the menus stay folded until asked for: they'd fill the page. */
  const [filtering, setFiltering] = useState(false)
  const all = library.savedQuotes()
  const namesOf = ({ item, person }: SavedQuote) =>
    item ? library.creditsOf(item).map((c) => c.person.name) : [person.name]

  const q = (params.get('q') ?? '').trim().toLocaleLowerCase()
  const chosen = Object.entries(fieldFilter(params, fields))
  const book = params.get('book')
  const shown = all.filter((saved) => {
    const { item, quote } = saved
    if (book && item?.externalIds.urdr !== book) return false
    const words = [quote.text, quote.note, quote.location, item?.title, ...namesOf(saved)]
    return (
      (!q || words.some((w) => w?.toLocaleLowerCase().includes(q))) &&
      chosen.every(([id, value]) => {
        const values = quote.fields?.[id] ?? []
        return value === ANY_OPTION ? values.length > 0 : values.includes(value)
      })
    )
  })

  if (all.length === 0)
    return (
      <div>
        <QuoteTabs />
        <p className="text-[var(--muted)]">
          No quotes yet. Select a passage while reading and choose “Save quote”, or open a book in{' '}
          <Link to="/library" className="underline">
            your catalogue
          </Link>{' '}
          and choose “Add a quote” for one you’re reading on paper.
        </p>
      </div>
    )

  const exportMarkdown = () => {
    const url = URL.createObjectURL(
      new Blob([toMarkdown(shown, namesOf)], { type: 'text/markdown' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = `urdr-quotes-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <QuoteTabs />
        <button
          type="button"
          onClick={exportMarkdown}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm hover:border-[var(--accent)]"
        >
          <Download aria-hidden size={14} />
          Export Markdown
        </button>
      </div>
      <div className="flex flex-wrap gap-2" role="search" aria-label="Filter quotes">
        <input
          type="search"
          aria-label="Find in quotes"
          placeholder="Find by words, title or name"
          value={params.get('q') ?? ''}
          onChange={(e) => {
            const next = new URLSearchParams(params)
            if (e.target.value) next.set('q', e.target.value)
            else next.delete('q')
            setParams(next, { replace: true })
          }}
          className={`${fieldClass} min-w-0 flex-1 basis-56`}
        />
        {fields.length > 0 && (
          <button
            type="button"
            aria-expanded={filtering}
            onClick={() => setFiltering(!filtering)}
            className={`${fieldClass} hidden items-center gap-2 touch:inline-flex`}
          >
            <SlidersHorizontal aria-hidden size={16} />
            Filters{chosen.length > 0 && ` (${chosen.length})`}
          </button>
        )}
        <div className={`contents ${filtering ? '' : 'touch:hidden'}`}>
          <FieldFilters />
        </div>
      </div>
      <p className="mt-3 text-sm text-[var(--muted)]" aria-live="polite">
        {shown.length === all.length
          ? `${all.length} ${all.length === 1 ? 'quote' : 'quotes'}`
          : `${shown.length} of ${all.length}`}
        {book && (
          <Link to="/quotes" className="ml-2 underline">
            Show all
          </Link>
        )}
      </p>
      <ul className="mt-4 space-y-6">
        {shown.map((saved) => (
          <li key={saved.quote.id}>
            <QuoteBody quote={saved.quote} />
            <p className="mt-1.5 text-sm">
              {saved.item ? (
                <>
                  <Link to={`/item/${saved.item.id}`} className="underline">
                    {saved.item.title}
                  </Link>
                  <span className="text-[var(--muted)]">
                    {namesOf(saved)
                      .map((name) => ` · ${name}`)
                      .join('')}
                  </span>
                </>
              ) : (
                <Link to={`/person/${saved.person.id}`} className="underline">
                  {saved.person.name}
                </Link>
              )}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
