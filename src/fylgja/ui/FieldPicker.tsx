import { X } from 'lucide-react'
import { useState } from 'react'
import type { FieldDef, FieldValues } from '../model/types.ts'
import { fieldClass, focusOnMount } from './controls.tsx'

const NEW = '\u0000new'

/** Chosen options as removable chips, with a menu of the rest and a way to add a new one. */
export function FieldPicker({
  field,
  values,
  onChange,
}: {
  field: FieldDef
  values: string[]
  onChange: (values: string[]) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const rest = field.options.filter((o) => !values.includes(o))

  const addDraft = () => {
    const name = draft?.trim()
    if (name) onChange([...values, name])
    setDraft(null)
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {values.map((v) => (
        <span
          key={v}
          className="flex items-center gap-1 rounded-full border border-[var(--accent)] py-0.5 pr-1 pl-2.5 text-sm"
        >
          {v}
          <button
            type="button"
            aria-label={`Remove ${v} from ${field.name}`}
            onClick={() => onChange(values.filter((x) => x !== v))}
            className="rounded-full p-0.5 text-[var(--muted)] hover:text-[var(--fg)]"
          >
            <X aria-hidden size={14} />
          </button>
        </span>
      ))}
      {draft === null ? (
        <select
          aria-label={`Add to ${field.name}`}
          value=""
          onChange={(e) => {
            if (e.target.value === NEW) setDraft('')
            else if (e.target.value) onChange([...values, e.target.value])
          }}
          className={`${fieldClass} max-w-full py-1`}
        >
          <option value="">Add…</option>
          {rest.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          <option value={NEW}>New category…</option>
        </select>
      ) : (
        <input
          ref={focusOnMount}
          aria-label={`New category for ${field.name}`}
          placeholder="New category"
          value={draft}
          maxLength={80}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addDraft()
            } else if (e.key === 'Escape') setDraft(null)
          }}
          onBlur={addDraft}
          className={`${fieldClass} py-1`}
        />
      )}
    </div>
  )
}

/** Chosen options, read-only. */
export function FieldChips({ fields, values }: { fields: FieldDef[]; values?: FieldValues }) {
  return fields.flatMap((f) =>
    (values?.[f.id] ?? []).map((v) => (
      <span
        key={`${f.id}-${v}`}
        title={f.name}
        className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs"
      >
        {v}
      </span>
    )),
  )
}
