import { Plus } from 'lucide-react'
import { useState } from 'react'
import { inCategory, type CategoryRef } from '../../library/library.ts'
import { useFields, useLibrary, useLibraryVersion, useTags } from '../../library/LibraryContext.tsx'
import { FLAGGED_GROUP } from '../../model/types.ts'
import { Dialog, DoneButton } from '../../ui/Dialog.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

/** Every category as a checklist, for one book or many. Ticking saves at once. */
export function CategoryPicker({
  ids,
  group: only,
  onClose,
}: {
  ids: string[]
  /** Offer just this group's categories. */
  group?: string
  onClose: () => void
}) {
  const library = useLibrary()
  useLibraryVersion()
  const tags = useTags()
  const fields = useFields()
  const [find, setFind] = useState('')
  const [group, setGroup] = useState('')
  const [error, setError] = useState<string | null>(null)
  const items = ids.flatMap((id) => library.getItem(id) ?? [])
  const q = find.trim().toLocaleLowerCase()

  const set = (category: CategoryRef, on: boolean) =>
    library.setCategory(ids, category, on).then(
      () => setError(null),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    )

  const groups = [
    { id: undefined, name: 'Categories', options: tags.map((t) => t.name) },
    ...fields.map((f) => ({ id: f.id, name: f.name, options: f.options })),
  ]
    .filter((g) => !only || g.id === only)
    .map((g) => ({
      ...g,
      // Typing a group's name shows the whole group.
      options: g.name.toLocaleLowerCase().includes(q)
        ? g.options
        : g.options.filter((o) => o.toLocaleLowerCase().includes(q)),
    }))
  const target = groups.find((g) => (g.id ?? '') === group) ?? groups[0]!
  const exists = target.options.some((o) => o.toLocaleLowerCase() === q)

  return (
    <Dialog
      title={
        items.length === 1
          ? `Categories for “${items[0]!.title}”`
          : `Categories for ${items.length} books`
      }
      onClose={onClose}
    >
      <input
        ref={focusOnMount}
        type="search"
        aria-label="Find or make a category"
        placeholder="Find a category, or type a new one"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        className={`${fieldClass} w-full`}
      />
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
      <div className="mt-3 min-h-40 flex-1 overflow-y-auto">
        {groups
          .filter((g) => g.options.length > 0)
          .map((g) => (
            <fieldset key={g.id ?? ''} className="mb-4">
              <legend className="mb-1 text-xs font-medium text-[var(--muted)]">{g.name}</legend>
              {g.options.map((name) => {
                const category = { fieldId: g.id, name }
                const count = items.filter((i) => inCategory(i, category)).length
                const some = count > 0 && count < items.length
                return (
                  <label
                    key={name}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1.5 text-sm hover:bg-[var(--surface-2)]"
                  >
                    <input
                      type="checkbox"
                      ref={(el) => {
                        if (el) el.indeterminate = some
                      }}
                      checked={count > 0 && !some}
                      onChange={() => void set(category, count < items.length)}
                    />
                    <span className="flex-1">{name}</span>
                    {some && <span className="text-xs text-[var(--muted)]">{count} of them</span>}
                  </label>
                )
              })}
            </fieldset>
          ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-sm">
        {q && !exists ? (
          <span className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1 underline"
              onClick={() =>
                void set({ fieldId: target.id, name: find.trim() }, true).then(() => setFind(''))
              }
            >
              <Plus aria-hidden size={16} />
              Make “{find.trim()}”
            </button>
            {!only && fields.length > 0 && (
              <select
                aria-label="Where the new category goes"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className={`${fieldClass} max-w-56 py-1`}
              >
                <option value="">in Categories</option>
                {fields.map((f) => (
                  <option key={f.id} value={f.id}>
                    in {f.name}
                  </option>
                ))}
              </select>
            )}
          </span>
        ) : only === FLAGGED_GROUP ? (
          <button
            type="button"
            className="underline"
            onClick={() =>
              void library
                .updateMany(ids, { best: false })
                .then(onClose, (e: unknown) => setError(e instanceof Error ? e.message : String(e)))
            }
          >
            Take out of favorites
          </button>
        ) : (
          <span className="text-xs text-[var(--muted)]">Changes save as you tick.</span>
        )}
        <DoneButton />
      </div>
    </Dialog>
  )
}
