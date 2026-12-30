import { Plus } from 'lucide-react'
import { useState } from 'react'
import { localDay } from '../../library/library.ts'
import type { Item, ReadDates } from '../../model/types.ts'
import { fieldClass } from '../../ui/controls.tsx'

const day = (iso: string) =>
  new Date(`${iso}T00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })

/** One reading in words, such as "Started Dec 30, 2026"; null when it has no dates. */
export function readInWords({ started, finished }: ReadDates): string | null {
  if (started && finished) return `Read ${day(started)} to ${day(finished)}`
  if (finished) return `Finished ${day(finished)}`
  return started ? `Started ${day(started)}` : null
}

/** The dates of each time the user read a book. */
export function ReadsEditor({
  item,
  onChange,
}: {
  item: Item
  onChange: (reads: ReadDates[]) => void
}) {
  const reads = item.reads ?? []
  const set = (id: string, patch: Partial<ReadDates>) =>
    onChange(reads.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  return (
    <div className="text-sm">
      <ul className="space-y-2">
        {reads.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2">
            <DayInput
              label="Started"
              value={r.started}
              onChange={(started) => set(r.id, { started })}
            />
            <DayInput
              label="Finished"
              value={r.finished}
              onChange={(finished) => set(r.id, { finished })}
            />
            <button
              type="button"
              className="text-xs text-[var(--muted)] underline"
              onClick={() => onChange(reads.filter((x) => x.id !== r.id))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() =>
          onChange([...reads, { id: crypto.randomUUID(), finished: localDay(new Date()) }])
        }
        className="mt-2 inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--fg)]"
      >
        <Plus aria-hidden size={16} />
        {reads.length ? 'Add another read' : 'Add the dates I read it'}
      </button>
    </div>
  )
}

/** Saves on leaving the field, so a year half typed isn't taken for the year 2. */
function DayInput({
  label,
  value = '',
  onChange,
}: {
  label: string
  value?: string
  onChange: (day: string | undefined) => void
}) {
  const [draft, setDraft] = useState(value)
  return (
    <label className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
      {label}
      <input
        type="date"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== value) onChange(draft || undefined)
        }}
        className={`${fieldClass} py-1 text-[var(--fg)]`}
      />
    </label>
  )
}
