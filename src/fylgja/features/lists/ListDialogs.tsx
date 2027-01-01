import { useState } from 'react'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { ListEntry, ReadingList } from '../../model/types.ts'
import { Dialog, DoneButton } from '../../ui/Dialog.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const button =
  'rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50'
/** As many as are worth looking through; the search narrows the rest. */
const SHOWN = 60

/** A name and a few words, for a list, a section or an entry's note. */
export function WordsDialog({
  title,
  first,
  second,
  action,
  onSave,
  onClose,
}: {
  title: string
  first?: { label: string; value: string }
  second: { label: string; value: string }
  action: string
  onSave: (first: string, second: string) => Promise<unknown>
  onClose: () => void
}) {
  const [name, setName] = useState(first?.value ?? '')
  const [about, setAbout] = useState(second.value)
  const [error, setError] = useState<string | null>(null)
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="space-y-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          onSave(name, about).then(onClose, (err: unknown) => setError(message(err)))
        }}
      >
        {first && (
          <label className="block">
            {first.label}
            <input
              ref={focusOnMount}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${fieldClass} mt-1 w-full`}
            />
          </label>
        )}
        <label className="block">
          {second.label}
          <textarea
            ref={first ? undefined : focusOnMount}
            rows={4}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            className={`${fieldClass} mt-1 w-full`}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className={button}>
          {action}
        </button>
      </form>
    </Dialog>
  )
}

/** Books and readings of the library's, ticked on and off, or only a title. Saves at once. */
export function EntriesDialog({
  list,
  section,
  onClose,
}: {
  list: ReadingList
  section: string | undefined
  onClose: () => void
}) {
  const library = useLibrary()
  useLibraryVersion()
  const [find, setFind] = useState('')
  const [title, setTitle] = useState('')
  const [by, setBy] = useState('')
  const [error, setError] = useState<string | null>(null)
  const words = find.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const found: (Omit<ListEntry, 'id'> & { kind: string })[] = [
    ...library
      .query({ text: find, sort: 'title' })
      .filter((row) => row.type === 'book')
      .map((row) => ({
        title: row.title,
        by: row.people.join(', ') || undefined,
        itemId: row.id,
        kind: 'Book',
      })),
    ...library
      .readings()
      .filter((r) => {
        const text = `${r.title} ${r.by ?? ''}`.toLocaleLowerCase()
        return words.every((w) => text.includes(w))
      })
      .map((r) => ({ title: r.title, by: r.by, readingId: r.id, kind: r.kind ?? '' })),
  ]
  const isOf = (a: Omit<ListEntry, 'id'>) => (e: ListEntry) =>
    e.section === section && (a.itemId ? e.itemId === a.itemId : e.readingId === a.readingId)
  const save = (change: (entries: ListEntry[]) => ListEntry[]) =>
    library
      .saveList(list.id, (l) => ({ entries: change(l.entries) }))
      .then(
        () => {
          setError(null)
          return true
        },
        (e: unknown) => {
          setError(message(e))
          return false
        },
      )
  const where = list.sections.find((s) => s.id === section)?.name ?? list.title

  return (
    <Dialog title={`Add to “${where}”`} onClose={onClose}>
      <input
        ref={focusOnMount}
        type="search"
        aria-label="Find in your library"
        placeholder="Find a book, essay or poem in your library"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        className={`${fieldClass} w-full`}
      />
      <ul className="mt-3 min-h-40 flex-1 overflow-y-auto">
        {found.slice(0, SHOWN).map(({ kind, ...entry }) => (
          <li key={entry.itemId ?? entry.readingId}>
            <label className="flex cursor-pointer items-center gap-3 rounded-md px-1.5 py-1.5 hover:bg-[var(--surface-2)]">
              <input
                type="checkbox"
                checked={list.entries.some(isOf(entry))}
                onChange={(e) => {
                  const on = e.target.checked
                  void save((all) =>
                    on
                      ? [...all, { ...entry, id: '', section }]
                      : all.filter((x) => !isOf(entry)(x)),
                  )
                }}
              />
              <span className="min-w-0 flex-1 text-sm">
                {entry.title}
                <span className="block truncate text-xs text-[var(--muted)]">{entry.by}</span>
              </span>
              <span className="shrink-0 text-xs text-[var(--muted)]">{kind}</span>
            </label>
          </li>
        ))}
        {found.length > SHOWN && (
          <li className="p-2 text-sm text-[var(--muted)]">
            {found.length - SHOWN} more. Search to narrow them down.
          </li>
        )}
        {found.length === 0 && (
          <li className="p-2 text-sm text-[var(--muted)]">Nothing in your library matches.</li>
        )}
      </ul>
      <form
        className="mt-3 border-t border-[var(--border)] pt-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          void save((all) => [...all, { id: '', section, title, by }]).then((saved) => {
            if (!saved) return
            setTitle('')
            setBy('')
          })
        }}
      >
        <p className="mb-2 font-medium">Something that isn’t in your library</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            aria-label="Title"
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={fieldClass}
          />
          <input
            aria-label="By"
            placeholder="By (optional)"
            value={by}
            onChange={(e) => setBy(e.target.value)}
            className={fieldClass}
          />
        </div>
        {error && (
          <p role="alert" className="mt-2">
            {error}
          </p>
        )}
        <div className="mt-3 flex items-center justify-between">
          <button type="submit" disabled={!title.trim()} className={button}>
            Add
          </button>
          <DoneButton />
        </div>
      </form>
    </Dialog>
  )
}
