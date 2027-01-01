import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useFields, useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { FieldDef } from '../../model/types.ts'
import { fieldClass } from '../../ui/controls.tsx'
import { SavedCopy } from '../../ui/SavedCopy.tsx'
import { CategoryPicker } from '../categories/CategoryPicker.tsx'
import { AddToList } from '../lists/AddToList.tsx'
import { ReadingDialog } from './ReadingDialog.tsx'
import {
  isIn,
  leafOf,
  matches,
  resourcesIn,
  topicTree,
  topOf,
  withoutTopic,
  type Resource,
  type Topic,
} from './topics.ts'

const quiet = 'underline text-[var(--muted)] hover:text-[var(--fg)]'
const NONE = 'No topic'
/** Not a name a topic can have, since those are trimmed. */
const NONE_VALUE = ' '
const count = (n: number) => `${n} ${n === 1 ? 'resource' : 'resources'}`

/** Books, essays, poems, talks and films together, by what they're about. */
export function TopicsPage() {
  const library = useLibrary()
  useLibraryVersion()
  const fields = useFields()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<Resource | 'new' | null>(null)

  const readings = library.readings()
  const loose = withoutTopic(library)
  const uses = (f: FieldDef) => readings.filter((r) => r.fields?.[f.id]?.length).length
  // The group with the most essays and talks in it, unless another was chosen.
  const group =
    fields.find((f) => f.id === params.get('group')) ??
    fields.toSorted((a, b) => uses(b) - uses(a))[0]
  if (!group)
    return (
      <div>
        <h1 className="text-2xl font-semibold">Topics</h1>
        <p className="mt-4 text-[var(--muted)]">
          Topics are the categories in your groups. Make a group from{' '}
          <Link to="/library" className="underline">
            your books
          </Link>
          , and what you put in it can be browsed here.
        </p>
        {loose.length > 0 && (
          <div className="mt-6">
            <Results title={NONE} shown={loose} />
          </div>
        )}
      </div>
    )

  const all = resourcesIn(library, group.id)
  const tree = topicTree(group.options)
  // A topic with others in it can be opened though it isn't a category itself.
  const names = [...tree.map((t) => t.name), ...group.options]
  const topic = names.find((o) => o === params.get('topic')) ?? null
  const top = tree.find((t) => topic !== null && t.name === topOf(topic))
  // Left out of every group, when there are any: here they can be given a topic again.
  const onLoose = topic === null && params.has('none') && loose.length > 0
  const text = params.get('q') ?? ''
  const kind = params.get('kind')
  const here = (onLoose ? loose : all).filter(
    (r) => (topic === null || isIn(r, topic)) && matches(r, text),
  )
  const kinds = [...new Set(here.map((r) => r.kind))].toSorted()
  const shown = here.filter((r) => !kind || r.kind === kind)

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [name, value] of Object.entries(changes))
      if (value) next.set(name, value)
      else next.delete(name)
    setParams(next, { replace: 'q' in changes })
  }
  const go = (name: string | null) => set({ topic: name, none: null, kind: null })
  const goLoose = () => set({ topic: null, none: '1', kind: null })

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Topics</h1>
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-fg)]"
        >
          <Plus aria-hidden size={16} />
          Add a resource
        </button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <select
          aria-label="Group of topics"
          value={group.id}
          onChange={(e) => setParams({ group: e.target.value, ...(onLoose && { none: '1' }) })}
          className={fieldClass}
        >
          {fields.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Topic"
          value={onLoose ? NONE_VALUE : (topic ?? '')}
          onChange={(e) => (e.target.value === NONE_VALUE ? goLoose() : go(e.target.value || null))}
          className={`${fieldClass} max-w-full md:hidden`}
        >
          <option value="">All topics</option>
          {group.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          {loose.length > 0 && <option value={NONE_VALUE}>{NONE}</option>}
        </select>
        <input
          type="search"
          aria-label="Find a resource"
          placeholder={topic ? `Find in ${leafOf(topic)}` : 'Find by title, author or idea'}
          value={text}
          onChange={(e) => set({ q: e.target.value || null })}
          className={`${fieldClass} min-w-48 flex-1`}
        />
        <select
          aria-label="Kind"
          value={kind ?? ''}
          onChange={(e) => set({ kind: e.target.value || null })}
          className={fieldClass}
        >
          <option value="">Every kind</option>
          {[...new Set([...kinds, ...(kind ? [kind] : [])])].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>

      <div className="mt-6 gap-8 md:flex">
        <nav aria-label="Topics" className="hidden w-60 shrink-0 text-sm md:block">
          <TopicButton
            name="All topics"
            n={all.length}
            on={topic === null && !onLoose}
            onClick={() => go(null)}
          />
          {tree.map((t) => (
            <div key={t.name}>
              <TopicButton
                name={t.name}
                n={all.filter((r) => isIn(r, t.name)).length}
                on={topic === t.name}
                onClick={() => go(t.name)}
              />
              {t === top && (
                <div className="mb-1 ml-3 border-l border-[var(--border)] pl-1">
                  {t.within.map((name) => (
                    <TopicButton
                      key={name}
                      name={leafOf(name)}
                      n={all.filter((r) => isIn(r, name)).length}
                      on={topic === name}
                      onClick={() => go(name)}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
          {loose.length > 0 && (
            <TopicButton name={NONE} n={loose.length} on={onLoose} onClick={goLoose} />
          )}
        </nav>
        <div className="min-w-0 flex-1">
          {topic === null && !onLoose && !text && !kind ? (
            <Overview tree={tree} all={all} go={go} />
          ) : (
            <Results
              title={onLoose ? NONE : topic ? leafOf(topic) : 'All topics'}
              within={topic === top?.name && !text ? (top?.within ?? []) : []}
              shown={shown}
              onEdit={setEditing}
            />
          )}
        </div>
      </div>

      {editing === 'new' && (
        <ReadingDialog group={group} topic={topic} onClose={() => setEditing(null)} />
      )}
      {editing && editing !== 'new' && editing.ofLibrary && (
        <CategoryPicker ids={[editing.id]} group={group.id} onClose={() => setEditing(null)} />
      )}
      {editing && editing !== 'new' && !editing.ofLibrary && (
        <ReadingDialog
          group={group}
          reading={readings.find((r) => r.id === editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function TopicButton({
  name,
  n,
  on,
  onClick,
}: {
  name: string
  n: number
  on: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex w-full items-baseline gap-2 rounded-md px-2 py-1 text-left ${
        on ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'hover:bg-[var(--surface-2)]'
      }`}
    >
      <span className="min-w-0 flex-1">{name}</span>
      <span className="text-xs opacity-70">{n}</span>
    </button>
  )
}

/** Every topic and what's within it, before one is chosen. */
function Overview({
  tree,
  all,
  go,
}: {
  tree: Topic[]
  all: Resource[]
  go: (name: string) => void
}) {
  if (tree.length === 0)
    return <p className="text-[var(--muted)]">This group has no topics in it yet.</p>
  return (
    <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
      {tree.map((t) => (
        <li key={t.name}>
          <h2 className="font-semibold">
            <button type="button" className="text-left hover:underline" onClick={() => go(t.name)}>
              {t.name}
            </button>
          </h2>
          <p className="text-xs text-[var(--muted)]">
            {count(all.filter((r) => isIn(r, t.name)).length)}
          </p>
          <ul className="mt-1 text-sm">
            {t.within.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  className="py-0.5 text-left hover:underline"
                  onClick={() => go(name)}
                >
                  {leafOf(name)}
                </button>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}

/** A topic's resources, under the topics within it. One in two of them is in both places. */
function Results({
  title,
  within = [],
  shown,
  onEdit,
}: {
  title: string
  within?: string[]
  shown: Resource[]
  /** Left out where there's no group to choose topics from. */
  onEdit?: (r: Resource) => void
}) {
  const parts = within
    .map((name) => ({ name: leafOf(name), items: shown.filter((r) => isIn(r, name)) }))
    .filter((p) => p.items.length > 0)
  const rest = shown.filter((r) => !within.some((name) => isIn(r, name)))
  if (rest.length > 0) parts.push({ name: parts.length > 0 ? 'More' : '', items: rest })
  return (
    <>
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="text-sm text-[var(--muted)]">{count(shown.length)}</p>
      {parts.map((p) => (
        <section key={p.name} className="mt-5">
          {p.name && <h3 className="mb-1.5 text-sm font-medium">{p.name}</h3>}
          <ul className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface)]">
            {p.items.map((r) => (
              <Row key={r.id} resource={r} onEdit={onEdit && (() => onEdit(r))} />
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

function Row({ resource, onEdit }: { resource: Resource; onEdit?: () => void }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [listing, setListing] = useState(false)
  const { title, by, kind, file, about } = resource
  const web = resource.link && /^https?:\/\//i.test(resource.link) ? resource.link : undefined
  return (
    <li className="px-3 py-2.5 text-sm">
      <div className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1">
          {resource.ofLibrary ? (
            <Link to={`/item/${resource.id}`} className="font-medium underline">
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
        <span className="shrink-0 text-xs text-[var(--muted)]">{kind}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {about && (
          <button
            type="button"
            aria-expanded={open}
            className={quiet}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Hide' : resource.ofLibrary ? 'Notes' : 'The idea'}
          </button>
        )}
        <SavedCopy file={file} className={quiet} onError={setError} />
        <button type="button" className={quiet} onClick={() => setListing(true)}>
          Add to a list
        </button>
        {onEdit && (
          <button type="button" className={quiet} onClick={onEdit}>
            {resource.ofLibrary ? 'Change topics' : 'Edit'}
          </button>
        )}
      </div>
      {open && about && <p className="mt-2 whitespace-pre-wrap">{about}</p>}
      {listing && (
        <AddToList
          entry={{ title, by, [resource.ofLibrary ? 'itemId' : 'readingId']: resource.id }}
          onClose={() => setListing(false)}
        />
      )}
      {error && (
        <p role="alert" className="mt-1">
          {error}
        </p>
      )}
    </li>
  )
}
