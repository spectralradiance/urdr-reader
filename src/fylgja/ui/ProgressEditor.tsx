import { useState, type FormEvent } from 'react'
import { useLibrary } from '../library/LibraryContext.tsx'
import type { Item } from '../model/types.ts'
import { fieldClass } from './controls.tsx'

/** A bar showing how far through something is. */
export function ProgressBar({ percent }: { percent: number }) {
  return (
    <span
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${percent}% read`}
      className="block h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]"
    >
      <span
        className="block h-full rounded-full bg-[var(--accent)]"
        style={{ width: `${percent}%` }}
      />
    </span>
  )
}

/** Says where the user has got to in a book read elsewhere, by page or by percent. */
export function ProgressEditor({ item }: { item: Item }) {
  const library = useLibrary()
  const [unit, setUnit] = useState<'page' | 'percent'>(item.pages ? 'page' : 'percent')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const percent = item.progress?.percent ?? 0

  const save = async () => {
    const n = Number(value)
    if (!value.trim() || !Number.isFinite(n)) return
    try {
      if (unit === 'page' && item.pages) {
        if (n < 0 || n > item.pages) throw new Error(`This book has ${item.pages} pages.`)
        await library.update(item.id, { progress: { page: n, percent: (n / item.pages) * 100 } })
      } else await library.update(item.id, { progress: { percent: n } })
      setValue('')
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="text-sm">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void save()
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input
          aria-label={unit === 'page' ? 'Page you’re on' : 'Percent read'}
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          // Also saved on moving on to something else, so "Done" doesn't lose it.
          onBlur={(e) => {
            if (!e.target.form?.contains(e.relatedTarget)) void save()
          }}
          placeholder={unit === 'page' ? String(item.progress?.page ?? 'Page') : `${percent}%`}
          className={`${fieldClass} w-20 py-1`}
        />
        {item.pages && (
          <select
            aria-label="Count by"
            value={unit}
            onChange={(e) => setUnit(e.target.value as typeof unit)}
            className={`${fieldClass} py-1`}
          >
            <option value="page">of {item.pages} pages</option>
            <option value="percent">percent</option>
          </select>
        )}
        <button type="submit" disabled={!value.trim()} className="underline disabled:opacity-60">
          Update
        </button>
        <button
          type="button"
          className="underline"
          onClick={() => void library.update(item.id, { status: 'done' })}
        >
          I’ve finished it
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-1">
          {error}
        </p>
      )}
    </div>
  )
}
