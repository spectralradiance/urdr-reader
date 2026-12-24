import { useState } from 'react'
import { Link } from 'react-router'
import {
  TARGETS,
  guessColumns,
  parseCsv,
  toRecords,
  type Column,
  type Table,
  type Target,
} from '../../import/csv.ts'
import { goodreadsRecords, isGoodreads } from '../../import/goodreads.ts'
import type { ImportChoices, ImportResult } from '../../library/library.ts'
import { useLibrary } from '../../library/LibraryContext.tsx'
import { MEDIA_TYPES, type MediaType } from '../../model/types.ts'
import { MEDIA_LABELS } from '../../sources/index.ts'
import { fieldClass } from '../../ui/controls.tsx'

const TARGET_LABEL: Record<Target, string> = {
  title: 'Title',
  credits: 'Authors or creators',
  year: 'Year',
  status: 'Read status',
  ownership: 'Ownership',
  best: 'Best books flag',
  link: 'Link',
  cover: 'Cover image address',
  tags: 'Categories',
  notes: 'Notes',
  field: 'A category group',
  skip: 'Leave out',
}

type State =
  | { step: 'choose'; error?: string }
  | { step: 'match'; name: string; table: Table; columns: Column[]; error?: string }
  | { step: 'working'; done: number; total: number }
  | ({ step: 'done'; untitled: number } & ImportResult)

export function ImportPage() {
  const library = useLibrary()
  const [type, setType] = useState<MediaType>('book')
  const [choices, setChoices] = useState<ImportChoices>({ add: true, fill: true })
  const [state, setState] = useState<State>({ step: 'choose' })

  const open = async (file: File | undefined) => {
    if (!file) return
    try {
      const table = parseCsv(await file.text())
      if (!table.rows.length) throw new Error('This file has no rows under its headings.')
      setState({ step: 'match', name: file.name, table, columns: guessColumns(table) })
    } catch (e) {
      setState({ step: 'choose', error: e instanceof Error ? e.message : String(e) })
    }
  }

  const run = async (table: Table, columns: Column[], name: string) => {
    const goodreads = isGoodreads(table)
    const { records, untitled } = goodreads
      ? goodreadsRecords(table)
      : toRecords(table, columns, type)
    setState({ step: 'working', done: 0, total: records.length })
    try {
      const result = await library.importMany(
        records,
        (goodreads ? [] : columns)
          .filter((c) => c.target === 'field')
          .map((c) => ({ name: c.heading, showInList: c.showInList })),
        (done) => setState({ step: 'working', done, total: records.length }),
        choices,
      )
      setState({ step: 'done', ...result, untitled })
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e)
      setState({ step: 'match', name, table, columns, error })
    }
  }

  return (
    <div>
      <h1 className="text-lg font-semibold">Import a list</h1>
      {state.step === 'choose' && (
        <div className="mt-2 max-w-xl text-sm">
          <p className="text-[var(--muted)]">
            Choose a CSV file with a heading row, such as a spreadsheet saved as CSV. You’ll see
            where each column goes before anything is added.
          </p>
          <p className="mt-3 text-[var(--muted)]">
            To bring your Goodreads shelves, open{' '}
            <a
              href="https://www.goodreads.com/review/import"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Import and export
            </a>{' '}
            on Goodreads, choose Export Library, and give the file it makes to Urdr. Ratings,
            reviews, dates, shelves and series come along.
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            onChange={(e) => void open(e.target.files?.[0])}
            className="mt-4"
          />
          {state.error && (
            <p role="alert" className="mt-3">
              {state.error}
            </p>
          )}
        </div>
      )}
      {state.step === 'match' && (
        <Match
          state={state}
          type={type}
          onType={setType}
          choices={choices}
          onChoices={setChoices}
          onColumns={(columns) => setState({ ...state, columns })}
          onCancel={() => setState({ step: 'choose' })}
          onImport={() => void run(state.table, state.columns, state.name)}
        />
      )}
      {state.step === 'working' && (
        <p className="mt-4" aria-live="polite">
          Working through {state.done} of {state.total}…
        </p>
      )}
      {state.step === 'done' && (
        <div className="mt-4 text-sm" role="status">
          <p>
            Added {state.added}.
            {state.filled.length > 0 && ` Filled in what was missing on ${state.filled.length}.`}
            {state.skipped.length > 0 && ` Left ${state.skipped.length} as they were.`}
            {state.untitled > 0 && ` Left out ${state.untitled} without a title.`}
          </p>
          {state.skipped.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer">See what was left as it was</summary>
              <ul className="mt-1 list-disc pl-5 text-[var(--muted)]">
                {state.skipped.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </details>
          )}
          {state.filled.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer">See what was filled in</summary>
              <ul className="mt-1 list-disc pl-5 text-[var(--muted)]">
                {state.filled.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </details>
          )}
          <Link to="/library" className="mt-3 inline-block underline">
            Go to your library
          </Link>
        </div>
      )}
    </div>
  )
}

function Match({
  state,
  type,
  onType,
  choices,
  onChoices,
  onColumns,
  onCancel,
  onImport,
}: {
  state: { name: string; table: Table; columns: Column[]; error?: string }
  type: MediaType
  onType: (t: MediaType) => void
  choices: ImportChoices
  onChoices: (c: ImportChoices) => void
  onColumns: (columns: Column[]) => void
  onCancel: () => void
  onImport: () => void
}) {
  const { table, columns } = state
  const change = (i: number, patch: Partial<Column>) =>
    onColumns(columns.map((c, n) => (n === i ? { ...c, ...patch } : c)))
  const goodreads = isGoodreads(table)
  const titles = goodreads ? 1 : columns.filter((c) => c.target === 'title').length
  return (
    <div className="mt-2 text-sm">
      <p className="text-[var(--muted)]">
        {state.name} has {table.rows.length} rows. Books and other items are matched by title and
        first author, and nothing you’ve already filled in is changed.
      </p>
      <div className="mt-3 grid gap-1.5">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={choices.add}
            onChange={(e) => onChoices({ ...choices, add: e.target.checked })}
          />
          Add what isn’t in your library yet
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={choices.fill}
            onChange={(e) => onChoices({ ...choices, fill: e.target.checked })}
          />
          Fill in what’s missing on books already there
        </label>
      </div>
      {goodreads ? (
        <p className="mt-4">
          This is a Goodreads export, so there’s nothing to match up. Your shelves become
          categories. Covers are shown from Open Library, by ISBN.
        </p>
      ) : (
        <>
          <label className="mt-4 flex items-center gap-2">
            These are
            <select
              value={type}
              onChange={(e) => onType(e.target.value as MediaType)}
              className={fieldClass}
            >
              {MEDIA_TYPES.map((t) => (
                <option key={t} value={t}>
                  {MEDIA_LABELS[t].plural}
                </option>
              ))}
            </select>
          </label>
          <ul className="mt-4 divide-y divide-[var(--border)]">
            {columns.map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-2">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-medium">{c.heading || '(no heading)'}</p>
                  <p className="truncate text-xs text-[var(--muted)]">
                    {c.samples.join(' | ') || 'Empty'}
                  </p>
                </div>
                {c.target === 'field' && (
                  <label className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={c.showInList}
                      onChange={(e) => change(i, { showInList: e.target.checked })}
                    />
                    Show in list
                  </label>
                )}
                <select
                  aria-label={`Where ${c.heading} goes`}
                  value={c.target}
                  onChange={(e) => change(i, { target: e.target.value as Target })}
                  className={fieldClass}
                >
                  {TARGETS.filter((t) => t !== 'field' || c.heading).map((t) => (
                    <option key={t} value={t}>
                      {TARGET_LABEL[t]}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </>
      )}
      {titles !== 1 && (
        <p role="alert" className="mt-3">
          Choose exactly one column as the title.
        </p>
      )}
      {state.error && (
        <p role="alert" className="mt-3">
          {state.error}
        </p>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          disabled={titles !== 1 || !(choices.add || choices.fill)}
          onClick={onImport}
          className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-60"
        >
          Import {table.rows.length} rows
        </button>
        <button type="button" className="underline" onClick={onCancel}>
          Choose another file
        </button>
      </div>
    </div>
  )
}
