import { Star, X } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'
import { MAX_TAG_LENGTH } from '../library/library.ts'
import { STATUSES, type MediaType, type Status } from '../model/types.ts'
import { STATUS_LABEL } from './labels.ts'

export const fieldClass =
  'rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm'

/** A `ref` that puts the cursor in a field the user has just asked for. */
export const focusOnMount = (el: HTMLElement | null) => el?.focus()

/** Status as a row of three buttons. */
export function StatusPicker({
  type,
  value,
  onChange,
}: {
  type: MediaType
  value: Status
  onChange: (s: Status) => void
}) {
  return (
    <div role="radiogroup" aria-label="Status" className="flex flex-wrap gap-1">
      {STATUSES.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={s === value}
          onClick={() => onChange(s)}
          className={`rounded-md border px-3 py-1 text-sm ${
            s === value
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--fg)]'
          }`}
        >
          {STATUS_LABEL[type][s]}
        </button>
      ))}
    </div>
  )
}

/** One to five stars. Choosing the current rating again clears it. */
export function RatingInput({
  value,
  onChange,
}: {
  value?: number
  onChange: (rating: number | null) => void
}) {
  return (
    <div role="radiogroup" aria-label="Rating" className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? '' : 's'}`}
          title={value === n ? 'Clear rating' : undefined}
          onClick={() => onChange(value === n ? null : n)}
          className="p-0.5 text-[var(--accent)]"
        >
          <Star aria-hidden size={20} fill={value && n <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </div>
  )
}

/** A read-only star count for lists. */
export function Stars({ value }: { value?: number }) {
  if (!value) return null
  return (
    <span className="text-xs text-[var(--accent)]" aria-label={`${value} of 5 stars`}>
      {'★'.repeat(value)}
    </span>
  )
}

/**
 * Tags as removable chips plus a field that adds one on Enter or comma, suggesting tags
 * already used elsewhere in the library.
 */
export function TagEditor({
  tags,
  suggestions,
  onChange,
  noun = 'tag',
  nounPlural = 'tags',
}: {
  tags: string[]
  suggestions: string[]
  onChange: (tags: string[]) => void
  /** What these are called, when they aren't tags. */
  noun?: string
  nounPlural?: string
}) {
  const [draft, setDraft] = useState('')
  const listId = useId()
  const lower = new Set(tags.map((t) => t.toLocaleLowerCase()))
  const options = suggestions.filter((s) => !lower.has(s.toLocaleLowerCase()))

  const add = () => {
    const parts = draft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
    if (parts.length) onChange([...tags, ...parts])
    setDraft('')
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add()
    } else if (e.key === 'Backspace' && draft === '' && tags.length) {
      onChange(tags.slice(0, -1))
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((t) => (
        <span
          key={t}
          className="flex items-center gap-1 rounded-full bg-[var(--surface-2)] py-0.5 pr-1 pl-2.5 text-sm"
        >
          {t}
          <button
            type="button"
            aria-label={`Remove ${noun} ${t}`}
            onClick={() => onChange(tags.filter((x) => x !== t))}
            className="min-h-0 min-w-0 rounded-full p-0.5 text-[var(--muted)] touch:p-2 hover:text-[var(--fg)]"
          >
            <X aria-hidden size={14} />
          </button>
        </span>
      ))}
      <input
        aria-label={`Add a ${noun}`}
        list={listId}
        value={draft}
        maxLength={MAX_TAG_LENGTH}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={add}
        placeholder={`Add ${tags.length ? noun : nounPlural}`}
        className="min-w-24 flex-1 bg-transparent px-1 py-0.5 text-sm outline-none"
      />
      <datalist id={listId}>
        {options.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </datalist>
    </div>
  )
}
