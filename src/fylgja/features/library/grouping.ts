import type { Library } from '../../library/library.ts'
import { COPY_KINDS, copiesOf } from '../../library/copies.ts'
import type { ItemRow } from '../../library/sqlIndex.ts'
import { OWNERSHIPS, STATUSES } from '../../model/types.ts'
import { COPY_LABEL, OWNERSHIP_LABEL, STATUS_LABEL_ANY } from '../../ui/labels.ts'

/** The value of `group` in the address for the plain categories, which belong to no group. */
export const BY_TAG = 'tag'

/** What books can be laid out under besides the user's own categories. */
export interface BuiltIn {
  /** The value of `group` in the address. */
  id: string
  label: string
  headings: string[]
  /** The heading for books under none of them. */
  rest: string
  of: (library: Library) => (row: ItemRow) => string[]
}

export const BUILT_IN: readonly BuiltIn[] = [
  {
    id: 'copy',
    label: 'where your copy is',
    headings: COPY_KINDS.map((k) => COPY_LABEL[k]),
    rest: COPY_LABEL.none,
    of: (library) => (row) => {
      const item = library.getItem(row.id)
      return item ? copiesOf(item).map((c) => COPY_LABEL[c.kind]) : []
    },
  },
  {
    id: 'own',
    label: 'ownership',
    headings: OWNERSHIPS.map((o) => OWNERSHIP_LABEL[o]),
    rest: 'Ownership not set',
    of: () => (row) => (row.ownership ? [OWNERSHIP_LABEL[row.ownership]] : []),
  },
  {
    id: 'status',
    label: 'read status',
    headings: STATUSES.map((s) => STATUS_LABEL_ANY[s]),
    rest: 'No status',
    of: () => (row) => [STATUS_LABEL_ANY[row.status]],
  },
]

export interface Shelf {
  /** Null for books in none of the categories. */
  name: string | null
  items: ItemRow[]
}

const fold = (s: string) => s.toLocaleLowerCase()

/**
 * Items under each category, in the categories' own order and their own order within each. One in
 * several categories is under them all, as a book can serve several chapters.
 */
export function groupItems(
  items: readonly ItemRow[],
  categories: readonly string[],
  categoriesOf: (item: ItemRow) => Iterable<string>,
): Shelf[] {
  const shelves = new Map(
    categories.map((name): [string, Shelf] => [fold(name), { name, items: [] }]),
  )
  const none: Shelf = { name: null, items: [] }
  for (const item of items) {
    const at = new Set([...categoriesOf(item)].map(fold))
    let placed = false
    for (const key of at) {
      const shelf = shelves.get(key)
      if (!shelf) continue
      shelf.items.push(item)
      placed = true
    }
    if (!placed) none.items.push(item)
  }
  return [...shelves.values(), none]
}

/** An item's categories in one group, with those its quotes have been given. */
export function categoriesIn(library: Library, group: string) {
  return (row: ItemRow): string[] => {
    if (group === BY_TAG) return row.tags
    const item = library.getItem(row.id)
    return [
      ...(item?.fields?.[group] ?? []),
      ...(item?.quotes ?? []).flatMap((q) => q.fields?.[group] ?? []),
    ]
  }
}
