import { useQuery } from '@tanstack/react-query'
import { Check, Plus, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { DropFiles } from '../../../features/add/DropFiles.tsx'
import { FreeBooks } from '../../../features/add/FreeBooks.tsx'
import { UploadFiles } from '../../../features/add/UploadFiles.tsx'
import { useItems, useLibrary } from '../../library/LibraryContext.tsx'
import { MEDIA_TYPES, type MediaType } from '../../model/types.ts'
import { useTmdbKey } from '../../settings/tmdbKey.ts'
import { MEDIA_LABELS, PROVIDERS } from '../../sources/index.ts'
import { MissingKeyError, type Provider, type SearchResult } from '../../sources/provider.ts'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { Cover } from '../../ui/Cover.tsx'
import { ItemRows } from '../../ui/ItemRows.tsx'

const isMediaType = (v: string | null): v is MediaType => MEDIA_TYPES.includes(v as MediaType)

/** Books shown from the library before “Show all”. */
const SOME = 6

/** Every way to add something: search for it, upload it, or open one of the free books. */
export function AddBooksPage() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q')?.trim() ?? ''
  const typeParam = params.get('type')
  const type: MediaType = isMediaType(typeParam) ? typeParam : 'book'
  const provider = PROVIDERS[type]
  const [draft, setDraft] = useState(q)
  // Part of the query key, so adding a key re-runs a film search that failed for lack of one.
  const tmdbKey = useTmdbKey()

  const results = useQuery({
    queryKey: ['search', provider.id, q, provider.id === 'tmdb' ? tmdbKey : null],
    queryFn: ({ signal }) => provider.search(q, signal),
    enabled: q !== '',
    retry: (count, error) => !(error instanceof MissingKeyError) && count < 1,
  })

  const go = (next: { q?: string; type?: MediaType }) => {
    const nq = next.q ?? q
    const nt = next.type ?? type
    setParams({ ...(nq ? { q: nq } : {}), ...(nt === 'book' ? {} : { type: nt }) })
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    go({ q: draft.trim() })
  }

  return (
    <DropFiles>
      <h1 className="text-2xl font-semibold">Discover</h1>
      <p className="mt-1 mb-4 text-sm text-[var(--muted)]">
        Search for a book, album or film, or upload your own files. You can also{' '}
        <Link to="/add/by-hand" className="underline">
          add one by hand
        </Link>{' '}
        or{' '}
        <Link to="/import" className="underline">
          import a list from Goodreads or a spreadsheet
        </Link>
        {inDesktopApp() && (
          <>
            , or{' '}
            <Link to="/suggest" className="underline">
              have books suggested
            </Link>
          </>
        )}
        .
      </p>
      <div role="tablist" aria-label="Media type" className="mb-3 flex gap-1">
        {MEDIA_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === type}
            onClick={() => go({ type: t })}
            className={`rounded-md px-3 py-1 text-sm ${
              t === type
                ? 'bg-[var(--surface-2)] font-medium'
                : 'text-[var(--muted)] hover:text-[var(--fg)]'
            }`}
          >
            {MEDIA_LABELS[t].plural}
          </button>
        ))}
      </div>

      <form onSubmit={submit} role="search" className="flex max-w-3xl gap-2">
        <label htmlFor="q" className="sr-only">
          {MEDIA_LABELS[type].placeholder}
        </label>
        <input
          id="q"
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={MEDIA_LABELS[type].placeholder}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
        <button
          type="submit"
          className="flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)]"
        >
          <Search aria-hidden size={16} />
          Search
        </button>
      </form>

      {type === 'movie' && !tmdbKey && (
        <p className="mt-4 rounded-md border border-[var(--border)] p-3 text-sm">
          Film search uses TMDB, which needs a free key of your own.{' '}
          <Link to="/settings" className="underline">
            Add it in Settings
          </Link>
          .
        </p>
      )}

      <div className="mt-5">
        <UploadFiles />
      </div>

      {q !== '' && <InLibrary key={q} q={q} type={type} />}
      {type === 'book' && <FreeBooks query={q} />}

      {q !== '' && (
        <section className="mt-8 max-w-3xl" aria-live="polite">
          <h2 className="mb-2 font-serif text-2xl">From {provider.name}</h2>
          {results.isPending && <p className="text-[var(--muted)]">Searching…</p>}
          {results.isError && !(results.error instanceof MissingKeyError) && (
            <p role="alert">
              Search failed: {results.error.message}.{' '}
              <button type="button" className="underline" onClick={() => void results.refetch()}>
                Try again
              </button>
            </p>
          )}
          {results.data?.length === 0 && (
            <p className="text-[var(--muted)]">Nothing found for “{q}”.</p>
          )}
          {results.data && results.data.length > 0 && (
            <ul className="divide-y divide-[var(--border)]">
              {results.data.map((r) => (
                <ResultRow key={r.sourceId} result={r} provider={provider} />
              ))}
            </ul>
          )}
        </section>
      )}
    </DropFiles>
  )
}

/** What the user has already, by title and name, so that it isn't added twice. */
function InLibrary({ q, type }: { q: string; type: MediaType }) {
  const library = useLibrary()
  useItems()
  const [all, setAll] = useState(false)
  const words = q.toLowerCase().split(/\s+/)
  const found = library.query({ type, sort: 'title' }).filter((i) => {
    const about = [i.title, ...i.people].join(' ').toLowerCase()
    return words.every((w) => about.includes(w))
  })
  if (!found.length) return null
  return (
    <section className="mt-8">
      <h2 className="font-serif text-2xl">In your catalog ({found.length})</h2>
      <ItemRows items={all ? found : found.slice(0, SOME)} layout="covers" />
      {found.length > SOME && !all && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-4 text-sm text-[var(--muted)] underline"
        >
          Show all {found.length}
        </button>
      )}
    </section>
  )
}

function ResultRow({ result, provider }: { result: SearchResult; provider: Provider }) {
  const library = useLibrary()
  useItems() // re-render when the library changes, so "Saved" stays current
  const savedId = library.findItem(provider.idsFor(result.sourceId))
  const [state, setState] = useState<{ saving: boolean; error?: string }>({ saving: false })

  const save = async () => {
    setState({ saving: true })
    try {
      // Saved under the title shown here, which may be a translation's.
      const details = await provider.getDetails(result.sourceId)
      await library.save({ ...details, title: result.title })
      setState({ saving: false })
    } catch (e) {
      setState({ saving: false, error: e instanceof Error ? e.message : String(e) })
    }
  }

  return (
    <li className="flex items-center gap-4 py-3">
      <Cover url={result.coverUrl} title={result.title} type={result.type} />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{result.title}</p>
        <p className="text-sm text-[var(--muted)]">
          {[result.byline, result.year].filter(Boolean).join(' · ')}
        </p>
        {state.error && (
          <p role="alert" className="mt-1 text-sm">
            Couldn't save: {state.error}
          </p>
        )}
      </div>
      {savedId ? (
        <Link
          to="/library"
          className="flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-[var(--muted)]"
        >
          <Check aria-hidden size={16} />
          Saved
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => void save()}
          disabled={state.saving}
          className="flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm font-medium hover:border-[var(--accent)] disabled:opacity-60"
        >
          <Plus aria-hidden size={16} />
          {state.saving ? 'Saving…' : 'Save'}
        </button>
      )}
    </li>
  )
}
