import { ArrowDown, ArrowLeft, ArrowUp, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { useTabTitle } from '../../../ui/tabs.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { ListPatch } from '../../library/library.ts'
import type { ListSection, ReadingList } from '../../model/types.ts'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { fieldClass } from '../../ui/controls.tsx'
import { suggestUrl } from '../suggest/suggesting.ts'
import { CategoryPicker } from '../categories/CategoryPicker.tsx'
import { ReadingDialog } from '../topics/ReadingDialog.tsx'
import { everything, matches, readingGroup, type Resource } from '../topics/topics.ts'
import { AddToList } from './AddToList.tsx'
import { EntriesDialog, ListDialog, SectionDialog, WordsDialog } from './ListDialogs.tsx'
import { quiet, Work } from './Work.tsx'
import {
  alsoUnder,
  booksOwned,
  entriesIn,
  inOrder,
  listed,
  moveEntry,
  onNoList,
  parted,
  putIn,
  shift,
  STAGES,
  type Listed,
} from './lists.ts'

const works = (n: number) => `${n} ${n === 1 ? 'work' : 'works'}`
/** A list no longer than this is shown with every section open. */
const SHORT = 30
/** As many as are worth looking through; the search narrows the rest. */
const FOUND = 60

/** Sections opened or closed since the app started, to be as they were on coming back to a list. */
const sectionsOpen = new Map<string, boolean>()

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

/** Where Topics and Writing were. An article's list has the ID the article had. */
export function WasElsewhere() {
  const library = useLibrary()
  const [params] = useSearchParams()
  const [group, topic] = [params.get('group'), params.get('topic')]
  const drawsOn = (l: ReadingList) =>
    l.sections.some((s) => s.topic?.group === group && (!topic || topic.startsWith(s.topic!.name)))
  const id = params.get('article') ?? library.lists().find(drawsOn)?.id
  return <Navigate to={id ? `/lists?list=${id}` : '/lists'} replace />
}

function Index({ missing, open }: { missing: boolean; open: (id: string) => void }) {
  const library = useLibrary()
  const look = useListed()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const lists = library.lists()
  const text = params.get('q') ?? ''
  const kind = params.get('kind') ?? ''
  const loose = onNoList(library)
  const onLoose = params.has('loose')
  const all = everything(library)
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params)
    next.delete('list')
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }
  const groups = STAGES.map((s) => ({ ...s, lists: lists.filter((l) => l.stage === s.stage) }))
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Lists</h1>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-fg)]"
        >
          <Plus aria-hidden size={16} />
          New list
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          type="search"
          aria-label="Find something to read"
          placeholder="Find by title, author or idea"
          value={text}
          onChange={(e) => set('q', e.target.value)}
          className={`${fieldClass} min-w-48 flex-1`}
        />
        <select
          aria-label="Kind"
          value={kind}
          onChange={(e) => set('kind', e.target.value)}
          className={fieldClass}
        >
          <option value="">Every kind</option>
          {[...new Set(all.map((r) => r.kind))].toSorted().map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {missing && <p className="mt-4">That list is no longer here.</p>}
      {text.trim() || kind || onLoose ? (
        <Found
          all={all.filter(
            (r) =>
              (!onLoose || loose.some((l) => l.id === r.id)) &&
              (!kind || r.kind === kind) &&
              matches(r, text),
          )}
          onBack={() => setParams({})}
        />
      ) : (
        <>
          {lists.length === 0 && (
            <p className="mt-6 text-[var(--muted)]">
              Nothing here yet. A reading list is a playlist for reading: books, essays and poems in
              the order you’d like to read them, in sections if you like. It can also gather what
              something you’re writing is to draw on.
            </p>
          )}
          {groups
            .filter((g) => g.lists.length > 0)
            .map((g) => (
              <section key={g.heading} className="mt-6" aria-label={g.heading}>
                {lists.some((l) => l.stage) && <h2 className="mb-2 font-semibold">{g.heading}</h2>}
                <ul className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface)]">
                  {g.lists.map((l) => {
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
              </section>
            ))}
          {loose.length > 0 && (
            <p className="mt-6 text-sm">
              <button type="button" className={quiet} onClick={() => set('loose', '1')}>
                On no list yet ({loose.length})
              </button>
            </p>
          )}
        </>
      )}
      {adding && <ListDialog onSaved={open} onClose={() => setAdding(false)} />}
    </div>
  )
}

/** Books and readings found among all there are, on a list or not. */
function Found({ all, onBack }: { all: Resource[]; onBack: () => void }) {
  const [error, setError] = useState<string | null>(null)
  return (
    <section className="mt-5" aria-label="Found">
      <div className="flex items-baseline gap-4 text-sm">
        <span className="text-[var(--muted)]">{works(all.length)}</span>
        <button type="button" className={quiet} onClick={onBack}>
          Back to the lists
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {all.slice(0, FOUND).map((r) => (
          <Unlisted key={r.id} resource={r} onError={setError} />
        ))}
      </ul>
      {all.length > FOUND && (
        <p className="mt-2 text-sm text-[var(--muted)]">
          {all.length - FOUND} more. Search to narrow them down.
        </p>
      )}
    </section>
  )
}

/** Something that isn't an entry of the list being looked at, if there is one. */
function Unlisted({
  resource,
  onAdd,
  group,
  onError,
}: {
  resource: Resource
  /** Puts it on the list it's shown below; without one, a list is asked for. */
  onAdd?: () => void
  /** Whose categories to change; the one readings are mostly in, when left out. */
  group?: string
  onError: (message: string | null) => void
}) {
  const library = useLibrary()
  const [dialog, setDialog] = useState<'list' | 'edit' | null>(null)
  const { id, title, by, ofLibrary } = resource
  const item = ofLibrary ? library.getItem(id) : undefined
  const reading = ofLibrary ? undefined : library.readings().find((r) => r.id === id)
  const close = () => setDialog(null)
  return (
    <>
      <Work
        title={title}
        by={by}
        item={item}
        reading={reading}
        onError={onError}
        actions={
          <>
            <button
              type="button"
              className={quiet}
              aria-label={`Add “${title}” to ${onAdd ? 'this' : 'a'} list`}
              onClick={onAdd ?? (() => setDialog('list'))}
            >
              {onAdd ? 'Add to this list' : 'Add to a list'}
            </button>
            <button
              type="button"
              className={quiet}
              aria-label={`Edit “${title}”`}
              onClick={() => setDialog('edit')}
            >
              {ofLibrary ? 'Categories' : 'Edit'}
            </button>
          </>
        }
      />
      {dialog === 'list' && (
        <AddToList
          entry={{ title, by, [ofLibrary ? 'itemId' : 'readingId']: id }}
          onClose={close}
        />
      )}
      {dialog === 'edit' && ofLibrary && (
        <CategoryPicker ids={[id]} group={group} onClose={close} />
      )}
      {dialog === 'edit' && reading && (
        <ReadingDialog group={groupOf(library, group)} reading={reading} onClose={close} />
      )}
    </>
  )
}

const groupOf = (library: ReturnType<typeof useLibrary>, id: string | undefined) =>
  library.fields().find((f) => f.id === id) ?? readingGroup(library)

function List({ list }: { list: ReadingList }) {
  const library = useLibrary()
  const all = useListed()(list)
  const next = all.find((x) => !x.read)
  const { books, owned } = booksOwned(all)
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
  const also = alsoUnder(library, list)
  const loose = entriesIn(list, undefined).length > 0 || list.sections.length === 0

  return (
    <div>
      <Link to="/lists" className={`inline-flex items-center gap-1 text-sm ${quiet}`}>
        <ArrowLeft aria-hidden size={14} />
        Lists
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{list.title}</h1>
      {list.about && <p className="mt-2 text-sm whitespace-pre-wrap">{list.about}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-[var(--muted)]">
          {works(all.length)}
          {books > 0 && ` · ${owned} of ${books} ${books === 1 ? 'book' : 'books'} owned`}
        </span>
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
        {inDesktopApp() && (
          <Link to={suggestUrl({ list: list.id })} className="underline">
            Suggest with AI
          </Link>
        )}
        <button type="button" className="underline" onClick={() => setDialog('edit')}>
          Edit
        </button>
        {removing ? (
          <span>
            Remove this list? What’s on it stays in Urdr.{' '}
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
          also={also(s)}
          startOpen={all.length <= SHORT || s.id === openFirst}
          arranging={arranging}
          change={change}
          onError={setError}
        />
      ))}

      {dialog === 'edit' && <ListDialog list={list} onClose={() => setDialog(null)} />}
      {dialog === 'section' && <SectionDialog list={list} onClose={() => setDialog(null)} />}
    </div>
  )
}

function Section({
  list,
  section,
  works: shown,
  also = [],
  startOpen,
  arranging,
  change,
  onError,
}: {
  list: ReadingList
  /** Left out for what's before the first section. */
  section?: ListSection
  works: Listed[]
  /** What else the section's topic has under it. */
  also?: Resource[]
  startOpen: boolean
  arranging: boolean
  change: Change
  onError: (message: string | null) => void
}) {
  const library = useLibrary()
  const place = `${list.id}/${section?.id ?? ''}`
  const [open, setOpen] = useState(sectionsOpen.get(place) ?? startOpen)
  const [dialog, setDialog] = useState<'add' | 'new' | 'edit' | null>(null)
  const id = `section-${section?.id ?? 'none'}`
  const topic = section?.topic
  const group = groupOf(library, topic?.group)
  const [more, setMore] = useState(false)
  return (
    <section className="mt-5" aria-label={section?.name ?? 'Before the sections'}>
      {section && (
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 font-semibold">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              onClick={() => {
                sectionsOpen.set(place, !open)
                setOpen(!open)
              }}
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
          {section && inDesktopApp() && (
            <Link
              to={suggestUrl({ list: list.id, section: section.id })}
              className={`ml-4 text-xs ${quiet}`}
            >
              Suggest
            </Link>
          )}
          {topic && also.length > 0 && (
            <div className="mt-3">
              <button
                type="button"
                aria-expanded={more}
                className="flex items-center gap-2 py-1 text-sm font-medium"
                onClick={() => setMore(!more)}
              >
                <ChevronRight
                  aria-hidden
                  size={14}
                  className={`text-[var(--muted)] ${more ? 'rotate-90' : ''}`}
                />
                More on this ({also.length})
              </button>
              {more &&
                parted(also, topic.name, group?.options ?? []).map((part) => (
                  <section key={part.name} className="mt-2 pl-6" aria-label={part.name || 'More'}>
                    {part.name && <h3 className="text-sm font-medium">{part.name}</h3>}
                    <ul className="divide-y divide-[var(--border)]">
                      {part.items.map((r) => (
                        <Unlisted
                          key={r.id}
                          resource={r}
                          group={topic.group}
                          onAdd={() =>
                            change((l) => ({
                              entries: [
                                ...l.entries,
                                {
                                  id: '',
                                  section: section.id,
                                  title: r.title,
                                  by: r.by,
                                  [r.ofLibrary ? 'itemId' : 'readingId']: r.id,
                                },
                              ],
                            }))
                          }
                          onError={onError}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
            </div>
          )}
        </div>
      )}
      {dialog === 'add' && (
        <EntriesDialog
          list={list}
          section={section?.id}
          onNew={() => setDialog('new')}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'new' && (
        <ReadingDialog
          group={group}
          topic={topic && group?.options.includes(topic.name) ? topic.name : null}
          onSaved={(readingId, { title, by }) =>
            library.saveList(list.id, (l) => ({
              entries: [...l.entries, { id: '', section: section?.id, title, by, readingId }],
            }))
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'edit' && section && (
        <SectionDialog list={list} section={section} onClose={() => setDialog(null)} />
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
  const [dialog, setDialog] = useState<'note' | 'edit' | null>(null)
  const { entry, title, by, item, reading, read } = work
  const finished = item?.status === 'done'
  const edit = (patch: { done?: true; note?: string }) => (l: ReadingList) => ({
    entries: l.entries.map((e) => (e.id === entry.id ? { ...e, ...patch } : e)),
  })
  return (
    <>
      <Work
        title={title}
        by={by}
        item={item}
        reading={reading}
        about={entry.note ?? reading?.about}
        muted={read}
        onError={onError}
        lead={
          <input
            type="checkbox"
            className="mt-1"
            aria-label={`“${title}” is read`}
            title={finished ? 'Finished in your catalog' : 'Tick once you’ve read it'}
            checked={read}
            disabled={finished}
            onChange={(e) => change(edit({ done: e.target.checked || undefined }))}
          />
        }
        end={
          arranging ? (
            <Arrows
              name={title}
              onMove={(step) => change((l) => ({ entries: moveEntry(l, entry.id, step) }))}
            />
          ) : undefined
        }
        actions={
          arranging && (
            <>
              <button type="button" className={quiet} onClick={() => setDialog('note')}>
                {entry.note ? 'Edit the note' : 'Add a note'}
              </button>
              {reading && (
                <button
                  type="button"
                  aria-label={`Edit “${title}”`}
                  className={quiet}
                  onClick={() => setDialog('edit')}
                >
                  Edit
                </button>
              )}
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
          )
        }
      />
      {dialog === 'note' && (
        <WordsDialog
          title={`Note on “${title}”`}
          second={{ label: 'Which part to read, or why it’s here', value: entry.note ?? '' }}
          action="Save"
          onSave={(_, note) => library.saveList(list.id, edit({ note }))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'edit' && reading && (
        <ReadingDialog
          group={groupOf(
            library,
            Object.keys(reading.fields ?? {}).find((id) =>
              list.sections.some((x) => x.topic?.group === id),
            ),
          )}
          reading={reading}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}
