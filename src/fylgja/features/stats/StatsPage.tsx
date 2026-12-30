import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { yearStats, yearsRead, type Finish } from '../../library/stats.ts'
import type { Item } from '../../model/types.ts'
import { ItemCover } from '../../ui/ItemCover.tsx'
import { ProgressBar } from '../../ui/ProgressEditor.tsx'
import { Stars, fieldClass } from '../../ui/controls.tsx'
import { categoryUrl } from '../categories/categoryUrl.ts'

const MONTHS = Array.from({ length: 12 }, (_, m) =>
  new Date(2000, m, 1).toLocaleDateString(undefined, { month: 'long' }),
)
const books = (n: number) => `${n} ${n === 1 ? 'book' : 'books'}`

/** What was read in a year, and the goal for it. */
export function StatsPage() {
  const library = useLibrary()
  useLibraryVersion()
  const [params, setParams] = useSearchParams()
  const [now] = useState(() => new Date())
  const thisYear = now.getFullYear()
  const items = library.allItems()
  const years = [...new Set([thisYear + 1, thisYear, ...yearsRead(items)])].toSorted(
    (a, b) => b - a,
  )
  const asked = Number(params.get('year'))
  const year = years.includes(asked) ? asked : thisYear
  const stats = yearStats(items, year)
  const undated = items.filter(
    (i) => i.type === 'book' && i.status === 'done' && !i.reads?.some((r) => r.finished),
  ).length

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{year} in books</h1>
        <select
          aria-label="Year"
          value={year}
          onChange={(e) => setParams({ year: e.target.value }, { replace: true })}
          className={fieldClass}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      <GoalCard key={year} year={year} now={now} done={stats.finishes.length} />

      {stats.finishes.length === 0 ? (
        <p className="mt-6 text-[var(--muted)]">
          No books finished in {year} yet. A book counts here once it has a finish date.
        </p>
      ) : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Figure label="Finished" value={books(stats.finishes.length)} />
            <Figure
              label="Pages"
              value={stats.pages ? stats.pages.toLocaleString() : 'Not known'}
              note={
                stats.pages && stats.withoutPages
                  ? `Not counting ${books(stats.withoutPages)} of unknown length`
                  : undefined
              }
            />
            <Figure
              label="Average rating"
              value={stats.averageRating ? `${stats.averageRating.toFixed(1)} of 5` : 'None rated'}
            />
            {stats.longest && (
              <Figure
                label="Longest"
                value={stats.longest.title}
                note={`${stats.longest.pages} pages`}
                item={stats.longest}
              />
            )}
          </dl>

          <h2 className="mt-8 font-medium">By month</h2>
          <MonthBars finishes={stats.finishes} months={stats.months} />

          {stats.categories.length > 0 && (
            <>
              <h2 className="mt-8 font-medium">Most-read categories</h2>
              <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                {stats.categories.map((c) => (
                  <li key={c.name}>
                    <Link
                      to={categoryUrl({ name: c.name })}
                      className="block rounded-full bg-[var(--surface-2)] px-3 py-1 hover:underline"
                    >
                      {c.name} <span className="text-[var(--muted)]">{c.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h2 className="mt-8 font-medium">What you read</h2>
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {stats.finishes.toReversed().map(({ item, day }, i) => (
              <li key={`${item.id}-${i}`} className="flex items-center gap-3 py-2 text-sm">
                <ItemCover item={{ ...item, readerId: item.externalIds.urdr }} size="h-15 w-10" />
                <Link to={`/item/${item.id}`} className="min-w-0 flex-1 hover:underline">
                  {item.title}
                </Link>
                <Stars value={item.rating} />
                <span className="text-xs text-[var(--muted)]">
                  {new Date(`${day}T12:00`).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {undated > 0 && (
        <p className="mt-8 text-sm text-[var(--muted)]">
          {books(undated)} marked read {undated === 1 ? 'has' : 'have'} no finish date, so{' '}
          {undated === 1 ? 'it isn’t' : 'they aren’t'} counted in any year. You can add dates on a
          book’s page.
        </p>
      )}
    </div>
  )
}

function Figure({
  label,
  value,
  note,
  item,
}: {
  label: string
  value: string
  note?: string
  item?: Item
}) {
  return (
    <div>
      <dt className="text-xs text-[var(--muted)]">{label}</dt>
      <dd className="text-lg leading-snug font-semibold">
        {item ? (
          <Link to={`/item/${item.id}`} className="line-clamp-2 hover:underline">
            {value}
          </Link>
        ) : (
          value
        )}
      </dd>
      {note && <dd className="text-xs text-[var(--muted)]">{note}</dd>}
    </div>
  )
}

const CHART_HEIGHT = 112

/** One column a month. The titles behind each show on hover or focus, and are listed below. */
function MonthBars({ finishes, months }: { finishes: Finish[]; months: number[] }) {
  const [at, setAt] = useState<number | null>(null)
  const most = Math.max(...months)
  const titles = (m: number) =>
    finishes.filter((f) => Number(f.day.slice(5, 7)) === m + 1).map((f) => f.item.title)
  return (
    <div className="mt-3">
      <ol className="grid grid-cols-12 items-end gap-1 border-b border-[var(--border)]">
        {months.map((n, m) => (
          <li key={m}>
            <button
              type="button"
              aria-label={`${MONTHS[m]}: ${books(n)}${n ? `. ${titles(m).join(', ')}` : ''}`}
              onMouseEnter={() => setAt(m)}
              onMouseLeave={() => setAt(null)}
              onFocus={() => setAt(m)}
              onBlur={() => setAt(null)}
              className="flex w-full cursor-default flex-col items-center justify-end"
              style={{ height: CHART_HEIGHT + 20 }}
            >
              {n > 0 && <span className="text-xs">{n}</span>}
              <span
                className="block w-full max-w-6 rounded-t bg-[var(--accent)]"
                style={{ height: (n / most) * CHART_HEIGHT }}
              />
            </button>
          </li>
        ))}
      </ol>
      <div
        aria-hidden
        className="mt-1 grid grid-cols-12 gap-1 text-center text-xs text-[var(--muted)]"
      >
        {MONTHS.map((name) => (
          <span key={name}>{name.slice(0, 1)}</span>
        ))}
      </div>
      <p className="mt-2 min-h-10 text-sm text-[var(--muted)]">
        {at === null
          ? 'Point at a month, or tap it, to see its books.'
          : `${MONTHS[at]}: ${titles(at).join(', ') || 'none finished'}`}
      </p>
    </div>
  )
}

/** The year's goal, and whether the user is keeping up with it. */
function GoalCard({ year, done, now }: { year: number; done: number; now: Date }) {
  const library = useLibrary()
  const goal = library.goal(year)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(String(goal ?? 24))
  const [error, setError] = useState<string | null>(null)

  const save = (n: number | null) =>
    library.setGoal(year, n).then(
      () => {
        setEditing(false)
        setError(null)
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    )

  const start = new Date(year, 0, 1).getTime()
  const end = new Date(year + 1, 0, 1).getTime()
  const share = Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)))
  const ahead = goal ? done - Math.floor(goal * share) : 0

  return (
    <section
      aria-label={`Goal for ${year}`}
      className="mt-4 rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 text-sm"
    >
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save(Number(draft))
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <label className="flex items-center gap-2">
            Books to read in {year}
            <input
              inputMode="numeric"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className={`${fieldClass} w-20 py-1`}
            />
          </label>
          <button
            type="submit"
            className="rounded-md bg-[var(--accent)] px-3 py-1.5 font-medium text-[var(--accent-fg)]"
          >
            Set goal
          </button>
          <button type="button" className="underline" onClick={() => setEditing(false)}>
            Cancel
          </button>
          {goal && (
            <button type="button" className="underline" onClick={() => void save(null)}>
              Remove goal
            </button>
          )}
        </form>
      ) : goal ? (
        <>
          <p className="mb-2 flex items-baseline justify-between gap-3">
            <span>
              <span className="text-lg font-semibold">
                {done} of {goal}
              </span>{' '}
              books
            </span>
            <button type="button" className="text-xs underline" onClick={() => setEditing(true)}>
              Change goal
            </button>
          </p>
          <ProgressBar percent={Math.min(100, Math.round((done / goal) * 100))} />
          {share > 0 && (
            <p className="mt-2 text-xs text-[var(--muted)]">
              {done >= goal
                ? 'You’ve reached your goal.'
                : share === 1
                  ? `${books(goal - done)} short of your goal.`
                  : ahead > 0
                    ? `${books(ahead)} ahead of schedule.`
                    : ahead < 0
                      ? `${books(-ahead)} behind schedule.`
                      : 'On schedule.'}
            </p>
          )}
        </>
      ) : (
        <p className="flex items-center justify-between gap-3">
          <span className="text-[var(--muted)]">No reading goal for {year}.</span>
          <button type="button" className="underline" onClick={() => setEditing(true)}>
            Set a goal
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2">
          {error}
        </p>
      )}
    </section>
  )
}
