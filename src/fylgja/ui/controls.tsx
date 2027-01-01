import { Star, X } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { MAX_TAG_LENGTH } from '../library/library.ts'
import { STATUSES, type MediaType, type Status } from '../model/types.ts'
import { STATUS_LABEL } from './labels.ts'

export const fieldClass =
  'rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm'

/** What opens something, in a row of things to read: the same for a book, an essay or a link. */
export const OPEN =
  'inline-flex shrink-0 items-center rounded-md border border-[var(--border)] px-3 py-1 text-sm hover:border-[var(--accent)]'

/** A `ref` that puts the cursor in a field the user has just asked for. */
export const focusOnMount = (el: HTMLElement | null) => el?.focus()

/** Status as a dropdown, named for the kind of thing it is. */
export function StatusPicker({
  id,
  type,
  value,
  onChange,
}: {
  id: string
  type: MediaType
  value: Status
  onChange: (s: Status) => void
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value as Status)}
      className={`${fieldClass} w-full`}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_LABEL[type][s]}
        </option>
      ))}
    </select>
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
  linkTo,
  noun = 'tag',
  nounPlural = 'tags',
}: {
  tags: string[]
  suggestions: string[]
  onChange: (tags: string[]) => void
  /** The page of everything with a tag, when there is one. */
  linkTo?: (tag: string) => string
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
          {linkTo ? (
            <Link to={linkTo(t)} className="hover:underline">
              {t}
            </Link>
          ) : (
            t
          )}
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
