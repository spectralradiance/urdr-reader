import { useState } from 'react'
import type { CategoryRef } from '../../library/library.ts'
import { useFields, useLibrary } from '../../library/LibraryContext.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

/** Names a new category; the caller then offers books to put in it. */
export function NewCategory({
  onClose,
  onMade,
}: {
  onClose: () => void
  onMade: (category: CategoryRef) => void
}) {
  const library = useLibrary()
  const fields = useFields()
  const [name, setName] = useState('')
  const [group, setGroup] = useState('')
  const [about, setAbout] = useState('')
  const [error, setError] = useState<string | null>(null)

  const make = async () => {
    const clean = name.replace(/\s+/g, ' ').trim()
    try {
      // A loose category exists once a book is in it; a group remembers its own.
      if (group) await library.updateField(group, { addOption: clean })
      if (about.trim()) await library.describeCategories(group || undefined, { [clean]: about })
      onMade({ fieldId: group || undefined, name: clean })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <Dialog title="New category" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void make()
        }}
        className="grid gap-4 text-sm"
      >
        <label className="grid gap-1">
          Name
          <input
            ref={focusOnMount}
            required
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={fieldClass}
          />
        </label>
        {fields.length > 0 && (
          <label className="grid gap-1">
            Group
            <select value={group} onChange={(e) => setGroup(e.target.value)} className={fieldClass}>
              <option value="">None</option>
              {fields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1">
          What belongs in it <span className="sr-only">(optional)</span>
          <textarea
            rows={3}
            value={about}
            placeholder="Optional. Used when sorting books with AI."
            onChange={(e) => setAbout(e.target.value)}
            className={fieldClass}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div>
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-60"
          >
            Next: choose books
          </button>
        </div>
      </form>
    </Dialog>
  )
}
