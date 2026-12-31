import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  useFields,
  useItems,
  useLibrary,
  useLibraryVersion,
  useTags,
} from '../../library/LibraryContext.tsx'
import {
  FLAGGED_GROUP,
  MEDIA_TYPES,
  OWNERSHIPS,
  STATUSES,
  type FieldDef,
} from '../../model/types.ts'
import { MEDIA_LABELS } from '../../sources/index.ts'
import { isIn, resourcesIn, topicTree } from '../topics/topics.ts'
import { OWNERSHIP_LABEL, STATUS_LABEL, STATUS_LABEL_ANY } from '../../ui/labels.ts'

interface Entry {
  /** The address parameter it sets, when not its group's own. */
  param?: string
  value: string
  label: string
  count: number
}

/** Adds one to each key's count. */
function tally(keys: Iterable<string | undefined>): Map<string, number> {
  const counts = new Map<string, number>()
  for (const k of keys) if (k !== undefined) counts.set(k, (counts.get(k) ?? 0) + 1)
  return counts
}

/** Everything the library can be narrowed by. Choosing an entry again lets go of it. */
export function Sidebar({
  onNewCategory,
  folded = false,
}: {
  onNewCategory: () => void
  /** Only the first group starts open: for narrow screens, where the books are below all this. */
  folded?: boolean
}) {
  const library = useLibrary()
  useLibraryVersion()
  const everything = useItems()
  const items = everything.filter((i) => i.type !== 'album')
  const filed = tally(items.flatMap((i) => i.tags.map((t) => t.toLowerCase())))
  const tags = useTags().flatMap((t) => {
    const count = filed.get(t.name.toLowerCase())
    return count ? [{ name: t.name, count }] : []
  })
  const fields = useFields()
  const authors = library.personCategories()

  const types = tally(everything.map((i) => i.type))
  const statuses = tally(items.map((i) => i.status))
  const owned = tally(items.map((i) => i.ownership))
  const readable = items.filter((i) => i.readerId).length
  const onlyBooks = items.every((i) => i.type === 'book')
  const statusLabel = onlyBooks ? STATUS_LABEL.book : STATUS_LABEL_ANY

  /** Items in each of a group's categories, counting an item once even if its quotes match too. */
  const fieldCounts = (id: string) =>
    tally(
      items.flatMap((row) => {
        const item = library.getItem(row.id)
        return [
          ...new Set([
            ...(item?.fields?.[id] ?? []),
            ...(item?.quotes ?? []).flatMap((q) => q.fields?.[id] ?? []),
          ]),
        ]
      }),
    )

  /** A group's categories as entries. */
  const options = (f: FieldDef): Entry[] => {
    const counts = fieldCounts(f.id)
    return f.options.map((o) => ({ value: o, label: o, count: counts.get(o) ?? 0 }))
  }
  // Groups that hold more than the books here: these are browsed on the Topics page.
  const readings = library.readings()
  const isTopics = (f: FieldDef) => readings.some((r) => r.fields?.[f.id]?.length)
  const flagged = fields.find((f) => f.id === FLAGGED_GROUP)

  return (
    <nav aria-label="Browse the library" className="text-sm">
      <button
        type="button"
        onClick={onNewCategory}
        className="mb-3 flex w-full items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-2 font-medium hover:border-[var(--accent)]"
      >
        <Plus aria-hidden size={16} />
        New category
      </button>
      <Group
        title={flagged?.name ?? 'Favorites'}
        param="best"
        open
        entries={[
          { value: '1', label: 'All favorites', count: items.filter((i) => i.best).length },
          ...(flagged ? options(flagged).map((e) => ({ ...e, param: `f.${flagged.id}` })) : []),
        ]}
      />
      {types.size > 1 && (
        <Group
          title="Kind"
          param="type"
          open={!folded}
          entries={MEDIA_TYPES.filter((t) => types.has(t)).map((t) => ({
            value: t,
            label: MEDIA_LABELS[t].plural,
            count: types.get(t) ?? 0,
          }))}
        />
      )}
      <Group
        title="Categories"
        param="tag"
        open={!folded}
        entries={tags.map((t) => ({ value: t.name, label: t.name, count: t.count }))}
        empty="None yet."
      />
      {fields
        .filter((f) => f !== flagged)
        .map((f) =>
          isTopics(f) ? (
            <Topics key={f.id} field={f} open={!folded} />
          ) : (
            <Group
              key={f.id}
              title={f.name}
              param={`f.${f.id}`}
              open={!folded && f.showInList}
              entries={options(f)}
              empty="No categories yet."
            />
          ),
        )}
      <Group
        title={onlyBooks ? 'Read status' : 'Status'}
        param="status"
        open={!folded}
        entries={STATUSES.filter((s) => statuses.has(s)).map((s) => ({
          value: s,
          label: statusLabel[s],
          count: statuses.get(s) ?? 0,
        }))}
      />
      {readable > 0 && (
        <Group
          title="In Urdr"
          param="here"
          open={!folded}
          entries={[{ value: '1', label: 'Can be read here', count: readable }]}
        />
      )}
      <Group
        title="Ownership"
        param="own"
        entries={OWNERSHIPS.filter((o) => owned.has(o)).map((o) => ({
          value: o,
          label: OWNERSHIP_LABEL[o],
          count: owned.get(o) ?? 0,
        }))}
      />
      {authors.length > 0 && (
        <Group
          title="Kinds of author"
          param="cat"
          entries={authors.map((c) => ({ value: c.name, label: c.name, count: c.count }))}
        />
      )}
    </nav>
  )
}

/** A group with essays, poems or talks in it. Its topics open where those are, with the books. */
function Topics({ field, open }: { field: FieldDef; open: boolean }) {
  const all = resourcesIn(useLibrary(), field.id)
  return (
    <details open={open} className="mb-3 break-inside-avoid">
      <summary className="cursor-pointer rounded-md py-1 text-xs font-medium text-[var(--muted)] hover:text-[var(--fg)]">
        {field.name}
      </summary>
      <ul>
        {[{ name: '' }, ...topicTree(field.options)].map(({ name }) => (
          <li key={name}>
            <Link
              to={`/topics?${new URLSearchParams({ group: field.id, ...(name && { topic: name }) })}`}
              className="flex items-baseline gap-2 rounded-md px-2 py-1 hover:bg-[var(--surface-2)] touch:items-center"
            >
              <span className="min-w-0 flex-1">{name || 'All topics'}</span>
              <span className="text-xs opacity-70">
                {name ? all.filter((r) => isIn(r, name)).length : all.length}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}

function Group({
  title,
  param,
  entries,
  open = false,
  empty,
}: {
  title: string
  param: string
  entries: Entry[]
  open?: boolean
  empty?: ReactNode
}) {
  const [params, setParams] = useSearchParams()
  const used = [...new Set([param, ...entries.map((e) => e.param ?? param)])]
  if (entries.length === 0 && !empty) return null
  return (
    // Closed groups still open when something in them is chosen.
    <details open={open || used.some((p) => params.has(p))} className="mb-3 break-inside-avoid">
      <summary className="cursor-pointer rounded-md py-1 text-xs font-medium text-[var(--muted)] hover:text-[var(--fg)]">
        {title}
      </summary>
      {entries.length === 0 && <p className="px-2 py-1 text-xs text-[var(--muted)]">{empty}</p>}
      <ul>
        {entries.map((e) => {
          const own = e.param ?? param
          const on = params.get(own)?.toLocaleLowerCase() === e.value.toLocaleLowerCase()
          return (
            <li key={`${own} ${e.value}`}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const next = new URLSearchParams(params)
                  // One choice in each group.
                  for (const p of used) next.delete(p)
                  if (!on) next.set(own, e.value)
                  setParams(next)
                }}
                className={`flex w-full items-baseline gap-2 rounded-md px-2 py-1 text-left touch:items-center ${
                  on ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'hover:bg-[var(--surface-2)]'
                }`}
              >
                <span className="min-w-0 flex-1">{e.label}</span>
                <span className="text-xs opacity-70">{e.count}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </details>
  )
}
