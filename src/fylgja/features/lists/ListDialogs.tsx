import { useState, type ReactNode } from 'react'
import { useFields, useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type {
  ArticleStage,
  ListEntry,
  ListSection,
  ListTopic,
  ReadingList,
} from '../../model/types.ts'
import { Dialog, DoneButton } from '../../ui/Dialog.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'
import { topicTree } from '../topics/topics.ts'
import { STAGES } from './lists.ts'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const button =
  'rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50'
/** As many as are worth looking through; the search narrows the rest. */
const SHOWN = 60

/** A name and a few words, for a list or an entry's note. */
export function WordsDialog({
  title,
  first,
  second,
  action,
  children,
  onSave,
  onClose,
}: {
  title: string
  first?: { label: string; value: string }
  second: { label: string; value: string }
  action: string
  /** More to choose, below the words. */
  children?: ReactNode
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
        {children}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className={button}>
          {action}
        </button>
      </form>
    </Dialog>
  )
}

/** A new list, or changes to one's name and what it's for. */
export function ListDialog({
  list,
  onSaved,
  onClose,
}: {
  list?: ReadingList
  onSaved?: (id: string) => void
  onClose: () => void
}) {
  const library = useLibrary()
  const fields = useFields()
  const [stage, setStage] = useState<string>(list?.stage ?? '')
  const [from, setFrom] = useState('')
  const group = fields.find((f) => f.id === from)
  return (
    <WordsDialog
      title={list ? 'Edit list' : 'New reading list'}
      first={{ label: 'Name', value: list?.title ?? '' }}
      second={{ label: 'What it’s for (optional)', value: list?.about ?? '' }}
      action={list ? 'Save' : 'Add list'}
      onSave={async (title, about) => {
        const id = await library.saveList(list?.id ?? null, {
          title,
          about,
          stage: (stage || undefined) as ArticleStage | undefined,
          ...(group && {
            sections: topicTree(group.options).map(({ name }) => ({
              id: '',
              name,
              topic: { group: group.id, name },
            })),
          }),
        })
        onSaved?.(id)
      }}
      onClose={onClose}
    >
      <label className="block">
        Is it for something you’re going to write?
        <select
          value={stage}
          onChange={(e) => setStage(e.target.value)}
          className={`${fieldClass} mt-1 w-full`}
        >
          {STAGES.map((s) => (
            <option key={s.choice} value={s.stage ?? ''}>
              {s.choice}
            </option>
          ))}
        </select>
      </label>
      {!list && fields.length > 0 && (
        <label className="block">
          Sections
          <select
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={`${fieldClass} mt-1 w-full`}
          >
            <option value="">None to start with</option>
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                One for each category in “{f.name}”
              </option>
            ))}
          </select>
        </label>
      )}
    </WordsDialog>
  )
}

const value = (t: ListTopic | undefined) => (t ? JSON.stringify([t.group, t.name]) : '')

/** A new section, or changes to one. */
export function SectionDialog({
  list,
  section,
  onClose,
}: {
  list: ReadingList
  section?: ListSection
  onClose: () => void
}) {
  const library = useLibrary()
  const fields = useFields()
  const [topic, setTopic] = useState<ListTopic | undefined>(section?.topic)
  return (
    <WordsDialog
      title={section ? 'Edit section' : 'New section'}
      first={{ label: 'Name', value: section?.name ?? '' }}
      second={{ label: 'What it’s about (optional)', value: section?.about ?? '' }}
      action={section ? 'Save' : 'Add section'}
      onSave={(name, about) =>
        library.saveList(list.id, (l) => ({
          sections: section
            ? l.sections.map((s) => (s.id === section.id ? { ...s, name, about, topic } : s))
            : [...l.sections, { id: '', name, about, topic }],
        }))
      }
      onClose={onClose}
    >
      {fields.length > 0 && (
        <label className="block">
          Below it, show everything in a category (optional)
          <select
            value={value(topic)}
            onChange={(e) => {
              const [group, name] = JSON.parse(e.target.value || '[]') as string[]
              setTopic(group && name ? { group, name } : undefined)
            }}
            className={`${fieldClass} mt-1 w-full`}
          >
            <option value="">None</option>
            {fields.map((f) => (
              <optgroup key={f.id} label={f.name}>
                {[...new Set([...topicTree(f.options).map((t) => t.name), ...f.options])].map(
                  (name) => (
                    <option key={name} value={value({ group: f.id, name })}>
                      {name}
                    </option>
                  ),
                )}
              </optgroup>
            ))}
          </select>
        </label>
      )}
    </WordsDialog>
  )
}

/** Books and readings of the library's, ticked on and off. Saves at once. */
export function EntriesDialog({
  list,
  section,
  onNew,
  onClose,
}: {
  list: ReadingList
  section: string | undefined
  /** For something that isn't in the library yet. */
  onNew: () => void
  onClose: () => void
}) {
  const library = useLibrary()
  useLibraryVersion()
  const [find, setFind] = useState('')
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
        () => setError(null),
        (e: unknown) => setError(message(e)),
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
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3 text-sm">
        <button type="button" className="underline" onClick={onNew}>
          Something that isn’t in your library
        </button>
        <DoneButton />
      </div>
    </Dialog>
  )
}
