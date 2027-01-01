import { ArrowDown, ArrowLeft, ArrowUp, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useTabTitle } from '../../../ui/tabs.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { ListPatch } from '../../library/library.ts'
import type { ListSection, ReadingList } from '../../model/types.ts'
import { ReadButton } from '../../ui/ReadButton.tsx'
import { SavedCopy } from '../../ui/SavedCopy.tsx'
import { fieldClass } from '../../ui/controls.tsx'
import { EntriesDialog, WordsDialog } from './ListDialogs.tsx'
import { entriesIn, inOrder, listed, moveEntry, putIn, shift, type Listed } from './lists.ts'

const works = (n: number) => `${n} ${n === 1 ? 'work' : 'works'}`
const quiet = 'underline text-[var(--muted)] hover:text-[var(--fg)]'
/** A list no longer than this is shown with every section open. */
const SHORT = 30

type Change = (change: ListPatch | ((list: ReadingList) => ListPatch)) => void

/** What the library has for each entry, looked up once for the page. */
function useListed() {
  const library = useLibrary()
  const readings = new Map(library.readings().map((r) => [r.id, r]))
  return (list: ReadingList): Listed[] =>
    inOrder(list).map((e) =>
      listed(
        e,
        (id) => library.getItem(id),
        (id) => readings.get(id),
      ),
    )
}

/** Reading lists: books, essays and poems in the order to read them, in sections. */
export function ListsPage() {
  const library = useLibrary()
  useLibraryVersion()
  const [params, setParams] = useSearchParams()
  const id = params.get('list')
  const list = library.lists().find((l) => l.id === id)
  useTabTitle(list?.title)
  return list ? (
    <List key={list.id} list={list} />
  ) : (
    <Index missing={id !== null} open={(made) => setParams({ list: made })} />
  )
}

function Index({ missing, open }: { missing: boolean; open: (id: string) => void }) {
  const library = useLibrary()
  const look = useListed()
  const [adding, setAdding] = useState(false)
  const lists = library.lists()
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Reading lists</h1>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-fg)]"
        >
          <Plus aria-hidden size={16} />
          New list
        </button>
      </div>
      {missing && <p className="mt-4">That list is no longer here.</p>}
      {lists.length === 0 ? (
        <p className="mt-6 text-[var(--muted)]">
          Nothing here yet. A reading list is a playlist for reading: books, essays and poems in the
          order you’d like to read them, in sections if you like.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface)]">
          {lists.map((l) => {
            const next = look(l).find((x) => !x.read)
            return (
              <li key={l.id}>
                <Link
                  to={`/lists?list=${l.id}`}
                  className="flex items-baseline gap-3 px-3 py-3 hover:bg-[var(--surface-2)]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{l.title}</span>
                    {next && (
                      <span className="block truncate text-sm text-[var(--muted)]">
                        Next: {next.title}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs text-[var(--muted)]">
                    {works(l.entries.length)}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {adding && (
        <WordsDialog
          title="New reading list"
          first={{ label: 'Name', value: '' }}
          second={{ label: 'What it’s for (optional)', value: '' }}
          action="Add list"
          onSave={async (title, about) => open(await library.saveList(null, { title, about }))}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  )
}

function List({ list }: { list: ReadingList }) {
  const library = useLibrary()
  const all = useListed()(list)
  const next = all.find((x) => !x.read)
  const [, setParams] = useSearchParams()
  const [arranging, setArranging] = useState(false)
  const [dialog, setDialog] = useState<'edit' | 'section' | null>(null)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const attempt = (work: Promise<unknown>) =>
    void work.then(
      () => setError(null),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    )
  const change: Change = (c) => attempt(library.saveList(list.id, c))
  // What's read next when the page opens; ticking on into a section doesn't close the one before.
  const [openFirst] = useState(next?.entry.section)
  const loose = entriesIn(list, undefined).length > 0 || list.sections.length === 0

  return (
    <div>
      <Link to="/lists" className={`inline-flex items-center gap-1 text-sm ${quiet}`}>
        <ArrowLeft aria-hidden size={14} />
        Reading lists
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{list.title}</h1>
      {list.about && <p className="mt-2 text-sm whitespace-pre-wrap">{list.about}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-[var(--muted)]">{works(all.length)}</span>
        <button
          type="button"
          aria-pressed={arranging}
          className="underline"
          onClick={() => setArranging(!arranging)}
        >
          {arranging ? 'Done arranging' : 'Arrange'}
        </button>
        <button type="button" className="underline" onClick={() => setDialog('section')}>
          Add a section
        </button>
        <button type="button" className="underline" onClick={() => setDialog('edit')}>
          Edit
        </button>
        {removing ? (
          <span>
            Remove this list? What’s on it stays in your library.{' '}
            <button
              type="button"
              className="underline"
              onClick={() => attempt(library.removeList(list.id).then(() => setParams({})))}
            >
              Remove
            </button>{' '}
            <button type="button" className="underline" onClick={() => setRemoving(false)}>
              Keep
            </button>
          </span>
        ) : (
          <button type="button" className={quiet} onClick={() => setRemoving(true)}>
            Remove
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm">
          {error}
        </p>
      )}

      {next && !arranging && (
        <section
          aria-label="Next"
          className="mt-5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        >
          <p className="text-xs text-[var(--muted)]">Next</p>
          <ul>
            <Row work={next} list={list} change={change} onError={setError} />
          </ul>
        </section>
      )}

      {loose && (
        <Section
          list={list}
          works={all.filter((x) => !x.entry.section)}
          startOpen
          arranging={arranging}
          change={change}
          onError={setError}
        />
      )}
      {list.sections.map((s) => (
        <Section
          key={s.id}
          list={list}
          section={s}
          works={all.filter((x) => x.entry.section === s.id)}
          startOpen={all.length <= SHORT || s.id === openFirst}
          arranging={arranging}
          change={change}
          onError={setError}
        />
      ))}

      {dialog === 'edit' && (
        <WordsDialog
          title="Edit list"
          first={{ label: 'Name', value: list.title }}
          second={{ label: 'What it’s for (optional)', value: list.about ?? '' }}
          action="Save"
          onSave={(title, about) => library.saveList(list.id, { title, about })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'section' && (
        <WordsDialog
          title="New section"
          first={{ label: 'Name', value: '' }}
          second={{ label: 'What it’s about (optional)', value: '' }}
          action="Add section"
          onSave={(name, about) =>
            library.saveList(list.id, (l) => ({
              sections: [...l.sections, { id: '', name, about }],
            }))
          }
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}

function Section({
  list,
  section,
  works: shown,
  startOpen,
  arranging,
  change,
  onError,
}: {
  list: ReadingList
  /** Left out for what's before the first section. */
  section?: ListSection
  works: Listed[]
  startOpen: boolean
  arranging: boolean
  change: Change
  onError: (message: string | null) => void
}) {
  const library = useLibrary()
  const [open, setOpen] = useState(startOpen)
  const [dialog, setDialog] = useState<'add' | 'edit' | null>(null)
  const id = `section-${section?.id ?? 'none'}`
  return (
    <section className="mt-5" aria-label={section?.name ?? 'Before the sections'}>
      {section && (
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 font-semibold">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              onClick={() => setOpen(!open)}
              className="flex w-full items-center gap-2 py-1 text-left"
            >
              <ChevronRight
                aria-hidden
                size={16}
                className={`shrink-0 text-[var(--muted)] ${open ? 'rotate-90' : ''}`}
              />
              <span className="min-w-0 flex-1">{section.name}</span>
              <span className="shrink-0 text-xs font-normal text-[var(--muted)]">
                {shown.length}
              </span>
            </button>
          </h2>
          {arranging && (
            <>
              <Arrows
                name={section.name}
                onMove={(by) => change((l) => ({ sections: shift(l.sections, section.id, by) }))}
              />
              <button
                type="button"
                className={`text-xs ${quiet}`}
                aria-label={`Edit the section “${section.name}”`}
                onClick={() => setDialog('edit')}
              >
                Edit
              </button>
              <button
                type="button"
                className={`text-xs ${quiet}`}
                aria-label={`Remove the section “${section.name}”`}
                title="What’s in it moves to the start of the list"
                onClick={() =>
                  change((l) => ({ sections: l.sections.filter((s) => s.id !== section.id) }))
                }
              >
                Remove
              </button>
            </>
          )}
        </div>
      )}
      {(open || !section) && (
        <div id={id} className={section ? 'pl-6' : ''}>
          {section?.about && <p className="mb-2 text-sm text-[var(--muted)]">{section.about}</p>}
          {shown.length > 0 && (
            <ul className="divide-y divide-[var(--border)]">
              {shown.map((w) => (
                <Row
                  key={w.entry.id}
                  work={w}
                  list={list}
                  arranging={arranging}
                  change={change}
                  onError={onError}
                />
              ))}
            </ul>
          )}
          <button
            type="button"
            className={`mt-1 inline-flex items-center gap-1 text-xs ${quiet}`}
            onClick={() => setDialog('add')}
          >
            Add something
          </button>
        </div>
      )}
      {dialog === 'add' && (
        <EntriesDialog list={list} section={section?.id} onClose={() => setDialog(null)} />
      )}
      {dialog === 'edit' && section && (
        <WordsDialog
          title="Edit section"
          first={{ label: 'Name', value: section.name }}
          second={{ label: 'What it’s about (optional)', value: section.about ?? '' }}
          action="Save"
          onSave={(name, about) =>
            library.saveList(list.id, (l) => ({
              sections: l.sections.map((s) => (s.id === section.id ? { ...s, name, about } : s)),
            }))
          }
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  )
}

function Arrows({ name, onMove }: { name: string; onMove: (by: -1 | 1) => void }) {
  return (
    <span className="flex shrink-0">
      {([-1, 1] as const).map((by) => {
        const Icon = by < 0 ? ArrowUp : ArrowDown
        return (
          <button
            key={by}
            type="button"
            aria-label={`Move “${name}” ${by < 0 ? 'up' : 'down'}`}
            onClick={() => onMove(by)}
            className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"
          >
            <Icon aria-hidden size={14} />
          </button>
        )
      })}
    </span>
  )
}

function Row({
  work,
  list,
  arranging = false,
  change,
  onError,
}: {
  work: Listed
  list: ReadingList
  arranging?: boolean
  change: Change
  onError: (message: string | null) => void
}) {
  const library = useLibrary()
  const [noting, setNoting] = useState(false)
  const { entry, title, by, item, reading, read } = work
  const finished = item?.status === 'done'
  const web = reading?.link && /^https?:\/\//i.test(reading.link) ? reading.link : undefined
  const kind = reading?.kind ?? (item ? 'Book' : undefined)
  const about = entry.note ?? reading?.about
  const edit = (patch: { done?: true; note?: string }) => (l: ReadingList) => ({
    entries: l.entries.map((e) => (e.id === entry.id ? { ...e, ...patch } : e)),
  })
  return (
    <li className="flex items-start gap-3 py-2 text-sm">
      <input
        type="checkbox"
        className="mt-1"
        aria-label={`“${title}” is read`}
        title={finished ? 'Finished in your library' : 'Tick once you’ve read it'}
        checked={read}
        disabled={finished}
        onChange={(e) => change(edit({ done: e.target.checked || undefined }))}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-3">
          <span className={`min-w-0 flex-1 ${read ? 'text-[var(--muted)]' : ''}`}>
            {item ? (
              <Link to={`/item/${item.id}`} className="font-medium underline">
                {title}
              </Link>
            ) : web ? (
              <a href={web} target="_blank" rel="noreferrer" className="font-medium underline">
                {title}
              </a>
            ) : (
              <span className="font-medium">{title}</span>
            )}
            {by && <span className="text-[var(--muted)]">, {by}</span>}
          </span>
          {kind && <span className="shrink-0 text-xs text-[var(--muted)]">{kind}</span>}
        </div>
        {about && <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap">{about}</p>}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs empty:hidden">
          <SavedCopy file={reading?.file} className={quiet} onError={onError} />
          {arranging && (
            <>
              <button type="button" className={quiet} onClick={() => setNoting(true)}>
                {entry.note ? 'Edit the note' : 'Add a note'}
              </button>
              {list.sections.length > 0 && (
                <select
                  aria-label={`Section of “${title}”`}
                  value={entry.section ?? ''}
                  onChange={(e) => {
                    const to = e.target.value || undefined
                    change((l) => ({ entries: putIn(l, entry.id, to) }))
                  }}
                  className={`${fieldClass} max-w-56 px-2 py-1 text-xs`}
                >
                  <option value="">Before the sections</option>
                  {list.sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                aria-label={`Take “${title}” off the list`}
                className={quiet}
                onClick={() =>
                  change((l) => ({ entries: l.entries.filter((e) => e.id !== entry.id) }))
                }
              >
                Remove
              </button>
            </>
          )}
        </div>
      </div>
      {arranging ? (
        <Arrows
          name={title}
          onMove={(step) => change((l) => ({ entries: moveEntry(l, entry.id, step) }))}
        />
      ) : (
        item?.externalIds.urdr && (
          <ReadButton
            readerId={item.externalIds.urdr}
            begun={item.status === 'in-progress' || Boolean(item.progress)}
            iconFor={title}
          />
        )
      )}
      {noting && (
        <WordsDialog
          title={`Note on “${title}”`}
          second={{ label: 'Which part to read, or why it’s here', value: entry.note ?? '' }}
          action="Save"
          onSave={(_, note) => library.saveList(list.id, edit({ note }))}
          onClose={() => setNoting(false)}
        />
      )}
    </li>
  )
}
