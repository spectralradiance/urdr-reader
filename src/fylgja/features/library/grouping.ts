import type { Library } from '../../library/library.ts'
import type { ItemRow } from '../../library/sqlIndex.ts'

/** The value of `group` in the address for the plain categories, which belong to no group. */
export const BY_TAG = 'tag'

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
