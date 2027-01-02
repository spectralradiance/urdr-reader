import { ArrowUp, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useFields, useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { FLAGGED_GROUP, type FieldDef } from '../../model/types.ts'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { sortUrl } from '../sort/sorting.ts'
import { fieldClass } from '../../ui/controls.tsx'

/** Making and changing the user's own multiselect fields. */
export function FieldSettings() {
  const library = useLibrary()
  const fields = useFields()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const run = (work: Promise<unknown>) =>
    work.then(
      () => setError(null),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    )

  const add = (e: FormEvent) => {
    e.preventDefault()
    void run(library.addField({ name }).then(() => setName('')))
  }

  return (
    <section id="fields" className="mt-10">
      <h2 className="font-medium">Category groups</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Sets of related categories, such as the chapters of something you’re writing. They’re listed
        together in the catalog, and can be put on a single quote as well as a book.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm">
          {error}
        </p>
      )}
      <div className="mt-3 grid gap-2">
        {fields.map((f) => (
          <FieldEditor key={f.id} field={f} run={run} />
        ))}
      </div>
      <form onSubmit={add} className="mt-3 flex gap-2">
        <input
          aria-label="New group name"
          placeholder="New group name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={`${fieldClass} min-w-0 flex-1`}
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-60"
        >
          Add group
        </button>
      </form>
    </section>
  )
}

function FieldEditor({
  field,
  run,
}: {
  field: FieldDef
  run: (work: Promise<unknown>) => Promise<void>
}) {
  const library = useLibrary()
  useLibraryVersion()
  const [option, setOption] = useState('')
  /** What the user has asked to delete and not yet confirmed: an option, or the whole field. */
  const [confirming, setConfirming] = useState<{ option?: string } | null>(null)
  const counts = library.optionCounts(field.id)
  const total = [...counts.values()].reduce((a, b) => a + b, 0)

  return (
    <details className="rounded-md border border-[var(--border)] p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        {field.name}{' '}
        <span className="font-normal text-[var(--muted)]">({field.options.length} categories)</span>
      </summary>
      <div className="mt-3 grid gap-3">
        <div className="grid gap-1">
          <span aria-hidden>Name</span>
          <NameInput
            value={field.name}
            label="Group name"
            onSave={(name) => run(library.updateField(field.id, { name }))}
          />
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={field.showInList}
            onChange={(e) =>
              void run(library.updateField(field.id, { showInList: e.target.checked }))
            }
          />
          Show in the catalog list
        </label>
        <ul className="grid gap-1.5">
          {field.options.map((o, i) => (
            <li key={o} className="flex items-center gap-2">
              <NameInput
                value={o}
                label={`Category ${o}`}
                onSave={(to) => run(library.changeOption(field.id, o, to))}
              />
              <span className="w-8 text-right text-xs text-[var(--muted)]" title="Times used">
                {counts.get(o) ?? 0}
              </span>
              <button
                type="button"
                aria-label={`Move ${o} up`}
                disabled={i === 0}
                onClick={() => void run(library.moveOptionUp(field.id, o))}
                className="p-1 text-[var(--muted)] hover:text-[var(--fg)] disabled:opacity-30"
              >
                <ArrowUp aria-hidden size={14} />
              </button>
              <button
                type="button"
                aria-label={`Delete ${o}`}
                onClick={() =>
                  counts.get(o)
                    ? setConfirming({ option: o })
                    : void run(library.changeOption(field.id, o, null))
                }
                className="p-1 text-[var(--muted)] hover:text-[var(--fg)]"
              >
                <Trash2 aria-hidden size={14} />
              </button>
            </li>
          ))}
        </ul>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (option.trim())
              void run(
                library.updateField(field.id, { addOption: option }).then(() => setOption('')),
              )
          }}
        >
          <input
            aria-label={`Add a category to ${field.name}`}
            placeholder="Add a category, then press Enter"
            value={option}
            maxLength={80}
            onChange={(e) => setOption(e.target.value)}
            className={`${fieldClass} w-full`}
          />
        </form>
        {inDesktopApp() && field.id !== FLAGGED_GROUP && (
          <Link to={sortUrl(field.id)} className="justify-self-start underline">
            Describe these, and sort books with AI
          </Link>
        )}
        {confirming ? (
          <p role="alert" className="flex flex-wrap items-center gap-3">
            {confirming.option !== undefined
              ? `Delete “${confirming.option}” and take it off ${counts.get(confirming.option) ?? 0} items or quotes?`
              : `Delete this group? Its categories come off ${total} books or quotes. The books stay.`}
            <button
              type="button"
              className="rounded-md bg-red-700 px-3 py-1 font-medium text-white"
              onClick={() => {
                void run(
                  confirming.option !== undefined
                    ? library.changeOption(field.id, confirming.option, null)
                    : library.removeField(field.id),
                )
                setConfirming(null)
              }}
            >
              Delete
            </button>
            <button type="button" className="underline" onClick={() => setConfirming(null)}>
              Cancel
            </button>
          </p>
        ) : (
          <div>
            <button
              type="button"
              className="text-[var(--muted)] underline"
              onClick={() => setConfirming({})}
            >
              Delete group
            </button>
          </div>
        )}
      </div>
    </details>
  )
}

/** Text that saves on Enter or on leaving it, and goes back to the saved name if refused. */
function NameInput({
  value,
  label,
  onSave,
}: {
  value: string
  label: string
  onSave: (value: string) => Promise<void>
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => {
    if (draft !== null && draft.trim() && draft.trim() !== value) void onSave(draft)
    setDraft(null)
  }
  return (
    <input
      aria-label={label}
      value={draft ?? value}
      maxLength={80}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          save()
        } else if (e.key === 'Escape') setDraft(null)
      }}
      className={`${fieldClass} min-w-0 flex-1 py-1`}
    />
  )
}
