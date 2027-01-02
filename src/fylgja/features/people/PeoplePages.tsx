import { ArrowLeft, Heart } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useTabTitle } from '../../../ui/tabs.ts'
import { MAX_TAG_LENGTH } from '../../library/library.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { Person } from '../../model/types.ts'
import { BestButton } from '../../ui/BestButton.tsx'
import { CategoryFilter, UNCATEGORIZED } from '../../ui/CategoryFilter.tsx'
import { QuotesEditor } from '../item/QuotesEditor.tsx'
import { ItemRows } from '../../ui/ItemRows.tsx'
import { TagEditor, fieldClass } from '../../ui/controls.tsx'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()

/** Everyone credited in the library, by last name, to browse or sort into categories. */
export function PeoplePage() {
  const library = useLibrary()
  useLibraryVersion()
  const [params, setParams] = useSearchParams()
  const [find, setFind] = useState('')
  /** The people ticked, or null when not choosing any. */
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null)
  const all = library.authors()
  const q = find.trim().toLocaleLowerCase()
  const category = params.get('cat')
  const flagged = params.get('best') === '1'
  const shown = all.filter(
    ({ person }) =>
      person.name.toLocaleLowerCase().includes(q) &&
      (!flagged || person.best) &&
      (!category ||
        (category === UNCATEGORIZED
          ? !person.categories
          : person.categories?.some((c) => same(c, category)))),
  )

  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          aria-label="Find a person"
          placeholder="Find an author or other creator"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          className={`${fieldClass} min-w-0 flex-1 basis-56`}
        />
        <CategoryFilter withNone />
        <button
          type="button"
          aria-pressed={flagged}
          onClick={() =>
            setParams(
              (old) => {
                const next = new URLSearchParams(old)
                if (flagged) next.delete('best')
                else next.set('best', '1')
                return next
              },
              { replace: true },
            )
          }
          className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:border-[var(--accent)] ${
            flagged ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-[var(--border)]'
          }`}
        >
          <Heart aria-hidden size={16} fill={flagged ? 'currentColor' : 'none'} />
          Favorites
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between text-sm text-[var(--muted)]">
        <span aria-live="polite">
          {q || category || flagged
            ? `${shown.length} of ${all.length}`
            : `${all.length} people, by last name`}
        </span>
        {all.length > 0 && (
          <button
            type="button"
            className="underline"
            onClick={() => setChosen(chosen ? null : new Set())}
          >
            {chosen ? 'Done' : 'Categorize several'}
          </button>
        )}
      </div>
      {chosen && (
        <CategorizeBar
          chosen={chosen}
          onSelectShown={() =>
            setChosen(new Set([...chosen, ...shown.map(({ person }) => person.id)]))
          }
          onClear={() => setChosen(new Set())}
        />
      )}
      {flagged && !q && !category && shown.length === 0 && (
        <p className="mt-4 text-sm text-[var(--muted)]">
          No favorites yet. Click the heart beside a name to put it here.
        </p>
      )}
      <ul className="mt-2 gap-8 sm:columns-2">
        {shown.map(({ person, count }) => (
          <li key={person.id} className="break-inside-avoid">
            {chosen ? (
              <label className="flex cursor-pointer items-start gap-2 py-1.5 touch:py-3">
                <input
                  type="checkbox"
                  className="mt-1.5"
                  checked={chosen.has(person.id)}
                  onChange={() => toggle(person.id)}
                />
                <PersonLine person={person} count={count} />
              </label>
            ) : (
              <div className="flex items-center gap-3 py-1">
                <Link
                  to={`/person/${person.id}`}
                  className="flex min-w-0 flex-1 py-1 touch:py-2.5 hover:underline"
                >
                  <PersonLine person={person} count={count} />
                </Link>
                <BestButton
                  name={person.name}
                  best={person.best}
                  onSet={(best) => library.flagPerson(person.id, best)}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function PersonLine({ person, count }: { person: Person; count: number }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        {person.name}
        {person.categories && (
          <span className="block text-xs text-[var(--muted)]">{person.categories.join(', ')}</span>
        )}
      </span>
      <span className="text-sm text-[var(--muted)]">{count}</span>
    </>
  )
}

/** Adds a category to everyone ticked, or takes it off them. */
function CategorizeBar({
  chosen,
  onSelectShown,
  onClear,
}: {
  chosen: ReadonlySet<string>
  onSelectShown: () => void
  onClear: () => void
}) {
  const library = useLibrary()
  const [name, setName] = useState('')
  const [said, setSaid] = useState('')
  const ready = chosen.size > 0 && name.trim() !== ''

  const apply = async (add: boolean) => {
    const category = name.trim()
    try {
      await library.categorize(chosen, (old) =>
        add ? [...old, category] : old.filter((c) => !same(c, category)),
      )
      setSaid(`${add ? 'Added' : 'Took off'} “${category}”: ${chosen.size} people.`)
      onClear()
    } catch (e) {
      setSaid(message(e))
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) void apply(true)
      }}
      className="sticky top-[calc(4rem+var(--music,0px))] z-10 mt-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="Category"
          placeholder="Category, such as Poet"
          list="person-categories"
          value={name}
          maxLength={MAX_TAG_LENGTH}
          onChange={(e) => setName(e.target.value)}
          className={`${fieldClass} min-w-0 flex-1 basis-40`}
        />
        <datalist id="person-categories">
          {library.personCategories().map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </datalist>
        <button
          type="submit"
          disabled={!ready}
          className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-60"
        >
          Add to {chosen.size}
        </button>
        <button
          type="button"
          disabled={!ready}
          onClick={() => void apply(false)}
          className="px-2 py-2 underline disabled:opacity-60"
        >
          Take off
        </button>
      </div>
      <p className="mt-2 flex flex-wrap gap-3 text-xs text-[var(--muted)]">
        <span>{chosen.size} ticked</span>
        <button type="button" className="underline" onClick={onSelectShown}>
          Tick everyone shown
        </button>
        <button type="button" className="underline" onClick={onClear}>
          Untick all
        </button>
        <span aria-live="polite">{said}</span>
      </p>
    </form>
  )
}

export function PersonPage() {
  const { id = '' } = useParams()
  const library = useLibrary()
  useLibraryVersion()
  const [error, setError] = useState<string | null>(null)
  const person = library.getPerson(id)
  useTabTitle(person?.name)
  if (!person) return <p className="text-[var(--muted)]">That person isn’t in your catalogue.</p>
  return (
    <div>
      <Link
        to="/people"
        className="mb-4 inline-flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--fg)]"
      >
        <ArrowLeft aria-hidden size={16} />
        People
      </Link>
      <div className="flex items-start gap-3">
        <h1 className="text-xl font-semibold">{person.name}</h1>
        <BestButton
          key={id}
          name={person.name}
          best={person.best}
          onSet={(best) => library.flagPerson(id, best)}
        />
      </div>
      <div className="mt-3 mb-4" role="group" aria-label="Categories">
        <p className="mb-1.5 text-sm font-medium">Categories</p>
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
          <TagEditor
            key={id}
            noun="category"
            nounPlural="categories"
            tags={person.categories ?? []}
            suggestions={library.personCategories().map((c) => c.name)}
            onChange={(next) =>
              void library
                .categorize([id], () => next)
                .then(
                  () => setError(null),
                  (e: unknown) => setError(message(e)),
                )
            }
          />
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm">
            {error}
          </p>
        )}
      </div>
      {/* Oldest first, and any without a year at the end. */}
      <ItemRows items={library.query({ personId: id, sort: 'year', reverse: true })} />
      <QuotesEditor key={`quotes-${id}`} of={person} />
    </div>
  )
}
