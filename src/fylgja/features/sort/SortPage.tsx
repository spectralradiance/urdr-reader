import { Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import type { CategoryRef } from '../../library/library.ts'
import { useFields, useLibrary, useLibraryVersion, useTags } from '../../library/LibraryContext.tsx'
import { FLAGGED_GROUP } from '../../model/types.ts'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { fieldClass } from '../../ui/controls.tsx'
import { byCategory, keyOf, localModels, namesIn, sorter, useSorting } from './sorting.ts'

const MODEL_KEY = 'urdr.sort.model'
const primary =
  'inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-60'
const quiet =
  'inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-2 text-sm hover:border-[var(--accent)] disabled:opacity-60'
const books = (n: number) => (n === 1 ? '1 book' : `${n.toLocaleString()} books`)

/** Puts books in categories by what the user says belongs in each, with a model on the computer. */
export function SortPage() {
  if (!inDesktopApp())
    return (
      <p className="text-[var(--muted)]">
        Sorting books with AI needs the Urdr app on a computer, where the model runs.
      </p>
    )
  return <Sort />
}

function Sort() {
  const library = useLibrary()
  useLibraryVersion()
  const tags = useTags()
  const fields = useFields()
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const chosen = (state as { ids?: string[] } | null)?.ids ?? []
  const sorting = useSorting()
  const [models, setModels] = useState<string[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [model, setModel] = useState(() => localStorage.getItem(MODEL_KEY) ?? '')
  const [which, setWhich] = useState<'chosen' | 'new' | 'all'>(chosen.length ? 'chosen' : 'new')
  const [single, setSingle] = useState<{ group: string; one: boolean } | null>(null)

  useEffect(() => {
    localModels().then(setModels, (e: unknown) =>
      setProblem(e instanceof Error ? e.message : String(e)),
    )
  }, [])

  const busy = sorting.doing !== undefined
  const waiting = sorting.suggestions.length > 0
  const asked = busy || waiting || sorting.applied ? (sorting.fieldId ?? '') : params.get('group')
  const field = fields.find((f) => f.id === asked)
  const fieldId = field?.id
  const using = models?.includes(model) ? model : (models?.[0] ?? '')

  const all = library.allItems().filter((i) => i.type === 'book')
  // A loose category may be only on music, which isn't sorted.
  const onBooks = new Set(all.flatMap((i) => i.tags.map((t) => t.toLowerCase())))
  const names =
    field?.options ?? tags.map((t) => t.name).filter((t) => onBooks.has(t.toLowerCase()))
  const described = names.filter((name) => library.descriptionOf({ fieldId, name }))
  const filed = all.filter((i) => namesIn(i, fieldId).length > 0)
  // As the group is used already: with one each, or with several.
  const several = filed.filter((i) => namesIn(i, fieldId).length > 1).length
  const one =
    single?.group === (fieldId ?? '') ? single.one : filed.length > 0 && several * 20 < filed.length
  const unfiled = all.filter((i) => namesIn(i, fieldId).length === 0)
  const choices = {
    new: unfiled,
    all: one ? unfiled : all,
    // With one to a book, those that have theirs are left alone.
    chosen: (one ? unfiled : all).filter((i) => chosen.includes(i.id)),
  }
  const ids = choices[which].map((i) => i.id)

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Sort books with AI</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Say what belongs in each category, and a model on this computer suggests which books go
        where. Nothing changes until you’ve looked, no book is taken out of a category, and nothing
        is sent anywhere.
      </p>

      {(problem ?? models?.length === 0) && (
        <p role="alert" className="mt-4 rounded-md border border-[var(--border)] p-3 text-sm">
          {problem ?? 'Ollama has no models yet.'} Sorting needs Ollama, with a model such as
          qwen3:14b.
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-end gap-3 text-sm">
        <label className="grid gap-1">
          Group
          <select
            value={fieldId ?? ''}
            disabled={busy || waiting}
            onChange={(e) => {
              sorter.clear()
              setParams(e.target.value ? { group: e.target.value } : {}, { replace: true, state })
            }}
            className={`${fieldClass} max-w-80`}
          >
            <option value="">Categories</option>
            {fields
              .filter((f) => f.id !== FLAGGED_GROUP)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
          </select>
        </label>
        {models && models.length > 1 && (
          <label className="grid gap-1">
            Model
            <select
              value={using}
              disabled={busy}
              onChange={(e) => {
                setModel(e.target.value)
                localStorage.setItem(MODEL_KEY, e.target.value)
              }}
              className={fieldClass}
            >
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {!waiting && (
        <>
          <section aria-labelledby="descriptions" className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="descriptions" className="font-medium">
                What belongs in each{' '}
                <span className="font-normal text-[var(--muted)]">
                  ({described.length} of {names.length} described)
                </span>
              </h2>
              {described.length < names.length && (
                <button
                  type="button"
                  disabled={busy || !using}
                  className={quiet}
                  onClick={() =>
                    void sorter.draft(library, {
                      fieldId,
                      model: using,
                      group: field?.name ?? 'Subjects',
                      names,
                    })
                  }
                >
                  <Sparkles aria-hidden size={16} />
                  Draft the missing ones
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Books are only sorted into categories with a description. Leave one empty to keep it
              out.
            </p>
            {names.length === 0 && <p className="mt-3 text-sm">No categories here yet.</p>}
            <ul className="mt-3 grid max-h-[28rem] gap-3 overflow-y-auto rounded-md border border-[var(--border)] p-3">
              {names.map((name) => (
                <li key={`${fieldId} ${name}`}>
                  <Description category={{ fieldId, name }} />
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Which books" className="mt-6 grid gap-3 text-sm">
            <label className="flex flex-wrap items-center gap-2">
              Sort
              <select
                value={which}
                disabled={busy}
                onChange={(e) => setWhich(e.target.value as typeof which)}
                className={fieldClass}
              >
                {chosen.length > 0 && (
                  <option value="chosen">the ones you selected ({choices.chosen.length})</option>
                )}
                <option value="new">books in none of these yet ({choices.new.length})</option>
                {!one && <option value="all">every book ({choices.all.length})</option>}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={one}
                disabled={busy}
                onChange={(e) => {
                  setSingle({ group: fieldId ?? '', one: e.target.checked })
                  if (e.target.checked && which === 'all') setWhich('new')
                }}
              />
              Only one category for each book
            </label>
            {one && which === 'chosen' && ids.length < chosen.length && (
              <p className="text-xs text-[var(--muted)]">
                Books that already have a category here are left out.
              </p>
            )}
            <div>
              <button
                type="button"
                disabled={busy || !using || !described.length || !ids.length}
                className={primary}
                onClick={() =>
                  void sorter.sort(library, { fieldId, model: using, names: described, ids, one })
                }
              >
                <Sparkles aria-hidden size={16} />
                Sort {books(ids.length)}
              </button>
            </div>
          </section>
        </>
      )}

      {busy && (
        <div className="mt-6 flex items-center gap-3 text-sm" role="status">
          <progress
            value={sorting.done}
            max={sorting.total}
            className="h-1.5 flex-1 accent-[var(--accent)]"
          />
          <span className="tabular-nums">
            {sorting.doing === 'sorting' ? 'Sorted' : 'Described'} {sorting.done} of {sorting.total}
          </span>
          <button type="button" className={quiet} onClick={sorter.stop}>
            Stop
          </button>
        </div>
      )}
      {sorting.error && (
        <p role="alert" className="mt-4 text-sm">
          {sorting.error}
        </p>
      )}
      {sorting.applied && (
        <p role="status" className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          {books(new Set(sorting.applied.map((s) => s.itemId)).size)} put in categories.
          <button type="button" className="underline" onClick={() => void sorter.undo(library)}>
            Undo
          </button>
        </p>
      )}
      {!busy && !waiting && !sorting.applied && sorting.total > 0 && sorting.unplaced > 0 && (
        <p role="status" className="mt-4 text-sm">
          No new places found for {books(sorting.done)}.
        </p>
      )}
      {waiting && <Suggestions />}
    </div>
  )
}

/** Saved on leaving it. */
function Description({ category }: { category: CategoryRef }) {
  const library = useLibrary()
  const [draft, setDraft] = useState<string | null>(null)
  const saved = library.descriptionOf(category)
  return (
    <label className="grid gap-1 text-sm">
      {category.name}
      <textarea
        rows={2}
        value={draft ?? saved}
        placeholder="What a book here is about"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null && draft !== saved)
            void library.describeCategories(category.fieldId, { [category.name]: draft })
          setDraft(null)
        }}
        className={`${fieldClass} w-full`}
      />
    </label>
  )
}

function Suggestions() {
  const library = useLibrary()
  const { suggestions, refused, doing, unplaced, done } = useSorting()
  const [applying, setApplying] = useState(false)
  const wanted = suggestions.filter((s) => !refused.has(keyOf(s)))
  const count = new Set(wanted.map((s) => s.itemId)).size
  const shelves = byCategory(suggestions).toSorted((a, b) => b[1].length - a[1].length)
  return (
    <section aria-label="Suggestions" className="mt-6">
      <div className="sticky top-[calc(4rem+var(--music,0px))] z-10 flex flex-wrap items-center gap-3 border-b border-[var(--border)] bg-[var(--bg)] py-3 text-sm">
        <button
          type="button"
          disabled={doing !== undefined || applying || !count}
          className={primary}
          onClick={() => {
            setApplying(true)
            void sorter.apply(library).finally(() => setApplying(false))
          }}
        >
          {applying ? 'Saving…' : `Put ${books(count)} in place`}
        </button>
        <button type="button" disabled={applying} className={quiet} onClick={sorter.clear}>
          Discard
        </button>
        <span className="text-[var(--muted)]">
          Untick what’s wrong.{' '}
          {unplaced > 0 && `${unplaced} of ${done} fit none of the categories.`}
        </span>
      </div>
      {shelves.map(([name, all]) => {
        const keys = all.map(keyOf)
        const on = keys.filter((k) => !refused.has(k)).length
        return (
          <fieldset key={name} className="mt-4">
            <legend className="text-sm font-medium">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  ref={(el) => {
                    if (el) el.indeterminate = on > 0 && on < keys.length
                  }}
                  checked={on === keys.length}
                  onChange={() => sorter.refuse(keys, on === keys.length)}
                />
                {name} <span className="font-normal text-[var(--muted)]">({on})</span>
              </label>
            </legend>
            <ul className="mt-1 pl-6">
              {all.map((s) => {
                const item = library.getItem(s.itemId)
                if (!item) return null
                const key = keyOf(s)
                return (
                  <li key={key} className="flex items-baseline gap-2 py-1 text-sm">
                    <input
                      type="checkbox"
                      aria-label={`${item.title} in ${name}`}
                      checked={!refused.has(key)}
                      onChange={(e) => sorter.refuse([key], !e.target.checked)}
                    />
                    <span>
                      <Link
                        to={`/item/${item.id}`}
                        state={{ from: '/sort' }}
                        className="hover:underline"
                      >
                        {item.title}
                      </Link>{' '}
                      <span className="text-[var(--muted)]">
                        {library
                          .creditsOf(item)
                          .map((c) => c.person.name)
                          .join(', ')}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </fieldset>
        )
      })}
    </section>
  )
}
