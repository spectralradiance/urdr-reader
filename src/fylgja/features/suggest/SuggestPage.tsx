import { Check, Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ModelPicker, ModelProblem, useLocalModel } from '../../../ai/LocalModel.tsx'
import { useFields, useLibrary, useLibraryVersion, useTags } from '../../library/LibraryContext.tsx'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { Cover } from '../../ui/Cover.tsx'
import { fieldClass } from '../../ui/controls.tsx'
import {
  aimOf,
  BEST,
  suggester,
  suggestUrl,
  targetKey,
  useSuggesting,
  type Source,
  type Suggested,
  type Target,
} from './suggesting.ts'

const DOING = {
  subjects: 'Looking along Open Library’s shelves',
  looking: 'Looking through your library',
  marking: 'Weighing up the likely ones',
  saying: 'Writing why',
}

/** Suggests what to read for a list or a category, from the library or from Open Library. */
export function SuggestPage() {
  if (!inDesktopApp())
    return (
      <p className="text-[var(--muted)]">
        Suggestions need the Urdr app on a computer, where the model runs.
      </p>
    )
  return <Suggest />
}

function Suggest() {
  const library = useLibrary()
  useLibraryVersion()
  const fields = useFields()
  const tags = useTags()
  const [params, setParams] = useSearchParams()
  const target: Target = Object.fromEntries(params)
  const now = useSuggesting()
  const local = useLocalModel()
  const [source, setSource] = useState<Source>(
    now.target === targetKey(target) ? now.source : 'library',
  )
  const [all, setAll] = useState(false)

  const aim = aimOf(library, target)
  const forList = target.list !== undefined
  // What in the library goes in a category is what sorting is for.
  const from = forList ? source : 'new'
  const busy = now.doing !== undefined
  const shown = now.target === targetKey(target)
  const described = [
    { id: '', name: 'Categories', options: tags.map((t) => t.name) },
    ...fields,
  ].map((f) => ({
    ...f,
    options: f.options.filter((name) =>
      library.descriptionOf({ fieldId: f.id || undefined, name }),
    ),
  }))

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Suggestions</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        What to read for a list or a category, chosen by a model on this computer from what you say
        it’s about. New books are real ones, found at Open Library, which is sent subjects and some
        of the titles and authors there already, to look for more like them.
      </p>
      <ModelProblem local={local} />

      <div className="mt-6 flex flex-wrap items-end gap-3 text-sm">
        <label className="grid min-w-0 gap-1">
          For
          <select
            value={aim ? targetKey(target) : ''}
            onChange={(e) => {
              setAll(false)
              setParams(new URLSearchParams(e.target.value), { replace: true })
            }}
            className={`${fieldClass} max-w-96`}
          >
            <option value="">Choose a list or category</option>
            {library.lists().map((l) => (
              <optgroup key={l.id} label={l.title}>
                <option value={targetKey({ list: l.id })}>{l.title}</option>
                {l.sections.map((s) => (
                  <option key={s.id} value={targetKey({ list: l.id, section: s.id })}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ))}
            {described
              .filter((f) => f.options.length > 0)
              .map((f) => (
                <optgroup key={f.id} label={f.name}>
                  {f.options.map((name) => (
                    <option key={name} value={targetKey({ group: f.id, category: name })}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
        </label>
        {forList && (
          <label className="grid gap-1">
            From
            <select
              value={from}
              disabled={busy}
              onChange={(e) => setSource(e.target.value as Source)}
              className={fieldClass}
            >
              <option value="library">What’s in Urdr</option>
              <option value="new">New books</option>
            </select>
          </label>
        )}
        <ModelPicker local={local} disabled={busy} />
        <button
          type="button"
          disabled={busy || !aim || !local.model}
          onClick={() => {
            setAll(false)
            void suggester.suggest(library, target, from, local.model)
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-60"
        >
          <Sparkles aria-hidden size={16} />
          Suggest
        </button>
      </div>
      {aim && (
        <p className="mt-3 text-sm whitespace-pre-wrap text-[var(--muted)]">
          {aim.about ?? 'It has no description yet. With one, suggestions fit better.'}
        </p>
      )}

      {busy && (
        <div className="mt-6 flex flex-wrap items-center gap-3 text-sm" role="status">
          <span>{DOING[now.doing!]}…</span>
          <progress
            {...(now.total ? { value: now.done, max: now.total } : {})}
            className="h-1.5 min-w-24 flex-1 accent-[var(--accent)]"
          />
          {!shown && (
            <Link
              to={suggestUrl(Object.fromEntries(new URLSearchParams(now.target)))}
              className="underline"
            >
              For something else
            </Link>
          )}
          <button
            type="button"
            className="rounded-md border border-[var(--border)] px-3 py-1.5 hover:border-[var(--accent)]"
            onClick={suggester.stop}
          >
            Stop
          </button>
        </div>
      )}
      {shown && now.error && (
        <p role="alert" className="mt-4 text-sm">
          {now.error}
        </p>
      )}
      {shown && now.subjects.length > 0 && (
        <p className="mt-4 text-xs text-[var(--muted)]">Looked under {now.subjects.join(', ')}.</p>
      )}
      {shown && now.finished && now.found.length === 0 && (
        <p className="mt-4 text-sm">Nothing found that fits well.</p>
      )}
      {shown && now.found.length > 0 && (
        <>
          <ul aria-label="Suggested" className="mt-4 divide-y divide-[var(--border)]">
            {(all ? now.found : now.found.slice(0, BEST)).map((s) => (
              <Row key={s.id} suggested={s} target={target} />
            ))}
          </ul>
          {!all && now.found.length > BEST && (
            <button type="button" className="mt-3 text-sm underline" onClick={() => setAll(true)}>
              Show {now.found.length - BEST} more
            </button>
          )}
          <p className="mt-4 text-xs text-[var(--muted)]">
            The reasons are the model’s own, and can be wrong.
          </p>
        </>
      )}
    </div>
  )
}

function Row({ suggested: s, target }: { suggested: Suggested; target: Target }) {
  const library = useLibrary()
  const [state, setState] = useState<{ adding: boolean; error?: string }>({ adding: false })
  const page =
    s.from === 'new' ? undefined : s.from === 'item' ? `/item/${s.id}` : `/reading/${s.id}`
  return (
    <li className="flex items-start gap-4 py-3 text-sm">
      {s.from === 'new' && <Cover url={s.coverUrl} title={s.title} type="book" />}
      <div className="min-w-0 flex-1">
        <p>
          {page ? (
            <Link to={page} state={{ from: suggestUrl(target) }} className="font-medium underline">
              {s.title}
            </Link>
          ) : (
            <a
              href={`https://openlibrary.org/works/${s.id}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium underline"
            >
              {s.title}
            </a>
          )}
          <span className="text-[var(--muted)]">
            {s.by && `, ${s.by}`}
            {s.year && `, ${s.year}`}
          </span>
          {s.kind && s.kind !== 'Book' && (
            <span className="ml-2 text-xs text-[var(--muted)]">{s.kind}</span>
          )}
        </p>
        {s.why && <p className="mt-0.5">{s.why}</p>}
        {state.error && <p role="alert">Couldn’t add it: {state.error}</p>}
      </div>
      {s.added ? (
        <span className="inline-flex items-center gap-1 px-3 py-1.5 text-[var(--muted)]">
          <Check aria-hidden size={16} />
          Added
        </span>
      ) : (
        <button
          type="button"
          disabled={state.adding}
          aria-label={`Add “${s.title}”`}
          title={s.from === 'new' ? 'Puts it in your catalog too' : undefined}
          onClick={() => {
            setState({ adding: true })
            suggester.add(library, target, s).then(
              () => setState({ adding: false }),
              (e: unknown) =>
                setState({ adding: false, error: e instanceof Error ? e.message : String(e) }),
            )
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 font-medium hover:border-[var(--accent)] disabled:opacity-60"
        >
          <Plus aria-hidden size={16} />
          {state.adding ? 'Adding…' : 'Add'}
        </button>
      )}
    </li>
  )
}
