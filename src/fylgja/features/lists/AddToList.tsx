import { useState } from 'react'
import { Link } from 'react-router'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { ListEntry } from '../../model/types.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { fieldClass } from '../../ui/controls.tsx'

/** Puts a book or reading on a reading list, in a section of it. */
export function AddToList({
  entry,
  onClose,
}: {
  entry: Omit<ListEntry, 'id'>
  onClose: () => void
}) {
  const library = useLibrary()
  useLibraryVersion()
  const lists = library.lists()
  const [chosen, setChosen] = useState(lists[0]?.id ?? '')
  const [section, setSection] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const list = lists.find((l) => l.id === chosen)
  const isThis = (e: ListEntry) =>
    entry.itemId ? e.itemId === entry.itemId : e.readingId === entry.readingId
  const on = lists.filter((l) => l.entries.some(isThis))
  const already = Boolean(list?.entries.some(isThis))

  const add = async () => {
    const added = { ...entry, id: '', section: section || undefined }
    if (list) await library.saveList(list.id, (l) => ({ entries: [...l.entries, added] }))
    else await library.saveList(null, { title: name, entries: [added] })
  }

  return (
    <Dialog title={`Add “${entry.title}” to a list`} onClose={onClose}>
      <form
        className="space-y-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          add().then(onClose, (err: unknown) =>
            setError(err instanceof Error ? err.message : String(err)),
          )
        }}
      >
        {on.length > 0 && (
          <p className="text-[var(--muted)]">
            On{' '}
            {on.map((l, i) => (
              <span key={l.id}>
                {i > 0 && ', '}
                <Link to={`/lists?list=${l.id}`} className="underline">
                  {l.title}
                </Link>
              </span>
            ))}
            .
          </p>
        )}
        <label className="block">
          List
          <select
            value={list ? chosen : ''}
            onChange={(e) => {
              setChosen(e.target.value)
              setSection('')
            }}
            className={`${fieldClass} mt-1 w-full`}
          >
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
            <option value="">A new list</option>
          </select>
        </label>
        {!list && (
          <label className="block">
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${fieldClass} mt-1 w-full`}
            />
          </label>
        )}
        {list && list.sections.length > 0 && (
          <label className="block">
            Section
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className={`${fieldClass} mt-1 w-full`}
            >
              <option value="">None, at the start</option>
              {list.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          type="submit"
          disabled={!list && !name.trim()}
          className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-50"
        >
          {already ? 'Add again' : 'Add'}
        </button>
      </form>
    </Dialog>
  )
}
