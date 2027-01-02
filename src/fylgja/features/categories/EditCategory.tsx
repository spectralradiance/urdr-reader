import { useState } from 'react'
import type { CategoryRef } from '../../library/library.ts'
import { MAX_OPTION_LENGTH, MAX_TAG_LENGTH } from '../../library/library.ts'
import { useFields, useLibrary } from '../../library/LibraryContext.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

/** Renames a category or moves it to another group, with everything in it. */
export function EditCategory({
  category,
  onClose,
  onSaved,
}: {
  category: CategoryRef
  onClose: () => void
  onSaved: (category: CategoryRef) => void
}) {
  const library = useLibrary()
  const fields = useFields()
  const [name, setName] = useState(category.name)
  const [group, setGroup] = useState(category.fieldId ?? '')
  const [about, setAbout] = useState(() => library.descriptionOf(category))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setSaving(true)
    try {
      const saved = await library.editCategory(category, { fieldId: group || undefined, name })
      await library.describeCategories(saved.fieldId, { [saved.name]: about })
      onSaved(saved)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSaving(false)
    }
  }

  return (
    <Dialog title="Edit category" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        className="grid gap-4 text-sm"
      >
        <label className="grid gap-1">
          Name
          <input
            ref={focusOnMount}
            required
            maxLength={group ? MAX_OPTION_LENGTH : MAX_TAG_LENGTH}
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
        <p className="text-xs text-[var(--muted)]">
          Its books and quotes come with it. Groups are made and renamed in Settings.
        </p>
        {error && <p role="alert">{error}</p>}
        <div>
          <button
            type="submit"
            disabled={!name.trim() || saving}
            className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
