import { Plus, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { COPY_FILTERS, copyFiltersOf, type CopyFilter } from '../../library/copies.ts'
import {
  useFields,
  useItems,
  useLibrary,
  useLibraryVersion,
  useTags,
} from '../../library/LibraryContext.tsx'
import type { ItemRow } from '../../library/sqlIndex.ts'
import { FLAGGED_GROUP, MEDIA_TYPES, OWNERSHIPS, STATUSES } from '../../model/types.ts'
import { MEDIA_LABELS } from '../../sources/index.ts'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { sortUrl } from '../sort/sorting.ts'
import { COPY_LABEL, OWNERSHIP_LABEL, STATUS_LABEL, STATUS_LABEL_ANY } from '../../ui/labels.ts'

interface Entry {
  /** The address parameter it sets, when not its group's own. */
  param?: string
  value: string
  label: string
  count: number
  /** How far in it goes, when it's one of those that make up an entry above. */
  depth?: 0 | 1 | 2
}

const COPY_DEPTH: Record<CopyFilter, 0 | 1 | 2> = {
  have: 0,
  physical: 1,
  digital: 1,
  'google-play': 2,
  kobo: 2,
  local: 2,
  drive: 2,
  'need-local': 0,
  'paper-only': 1,
  elsewhere: 1,
  none: 1,
}
const INDENT = ['pl-2', 'pl-5', 'pl-8']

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
  /** Only favorites and the kinds of copy start open: for narrow screens, where the books are below all this. */
  folded?: boolean
}) {
  const library = useLibrary()
  useLibraryVersion()
  const everything = useItems()
  const items = everything.filter((i) => i.type !== 'album')
  const authors = library.personCategories()

  const types = tally(everything.map((i) => i.type))
  const statuses = tally(items.map((i) => i.status))
  const owned = tally(items.map((i) => i.ownership))
  const copies = tally(
    items.flatMap((row) => {
      const item = library.getItem(row.id)
      return item ? copyFiltersOf(item) : []
    }),
  )
  const readable = items.filter((i) => i.readerId).length
  const onlyBooks = items.every((i) => i.type === 'book')
  const statusLabel = onlyBooks ? STATUS_LABEL.book : STATUS_LABEL_ANY

  return (
    <nav aria-label="Browse the catalog" className="text-sm">
      <button
        type="button"
        onClick={onNewCategory}
        className="mb-3 flex w-full items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-2 font-medium hover:border-[var(--accent)]"
      >
        <Plus aria-hidden size={16} />
        New category
      </button>
      {inDesktopApp() && (
        <Link
          to={sortUrl()}
          className="-mt-1 mb-3 flex w-full items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-2 font-medium hover:border-[var(--accent)]"
        >
          <Sparkles aria-hidden size={16} />
          Sort with AI
        </Link>
      )}
      <FavoriteGroup items={items} />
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
        title="Your copy"
        param="copy"
        open
        entries={COPY_FILTERS.filter((c) => copies.has(c)).map((c) => ({
          value: c,
          label: COPY_LABEL[c],
          count: copies.get(c) ?? 0,
          depth: COPY_DEPTH[c],
        }))}
      />
      <CategoryGroups items={items} folded={folded} />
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

/**
 * Each of the user's groups with its categories, and how many of these items are in each, counting
 * an item once even if its quotes match too. With `filled`, only those with something in them.
 */
function useGroups(items: ItemRow[], filled: boolean) {
  const library = useLibrary()
  const groups = useFields().map((field) => {
    const counts = tally(
      items.flatMap((row) => {
        const item = library.getItem(row.id)
        return [
          ...new Set([
            ...(item?.fields?.[field.id] ?? []),
            ...(item?.quotes ?? []).flatMap((q) => q.fields?.[field.id] ?? []),
          ]),
        ]
      }),
    )
    const entries: Entry[] = field.options
      .map((o) => ({ value: o, label: o, count: counts.get(o) ?? 0 }))
      .filter((e) => !filled || e.count > 0)
    return { field, entries }
  })
  return {
    flagged: groups.find((g) => g.field.id === FLAGGED_GROUP),
    groups: groups.filter((g) => g.field.id !== FLAGGED_GROUP),
  }
}

interface Groups {
  items: ItemRow[]
  /** Leaves out categories none of these items are in. */
  filled?: boolean
  folded?: boolean
}

export function FavoriteGroup({ items, filled = false }: Groups) {
  const { flagged } = useGroups(items, filled)
  const best = items.filter((i) => i.best).length
  return (
    <Group
      title={flagged?.field.name ?? 'Favorites'}
      param="best"
      open
      entries={[
        ...(filled && !best ? [] : [{ value: '1', label: 'All favorites', count: best }]),
        ...(flagged?.entries ?? []).map((e) => ({ ...e, param: `f.${FLAGGED_GROUP}` })),
      ]}
    />
  )
}

export function CategoryGroups({ items, filled = false, folded = false }: Groups) {
  const { groups } = useGroups(items, filled)
  const filed = tally(items.flatMap((i) => i.tags.map((t) => t.toLowerCase())))
  const tags = useTags().flatMap((t) => {
    const count = filed.get(t.name.toLowerCase())
    return count ? [{ value: t.name, label: t.name, count }] : []
  })
  return (
    <>
      <Group
        title="Categories"
        param="tag"
        open={!folded}
        entries={tags}
        empty={filled ? undefined : 'None yet.'}
      />
      {groups.map(({ field, entries }) => (
        <Group
          key={field.id}
          title={field.name}
          param={`f.${field.id}`}
          open={!folded && field.showInList}
          entries={entries}
          empty={filled ? undefined : 'No categories yet.'}
        />
      ))}
    </>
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
                className={`flex w-full items-baseline gap-2 rounded-md py-1 pr-2 text-left touch:items-center ${INDENT[e.depth ?? 0]} ${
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
