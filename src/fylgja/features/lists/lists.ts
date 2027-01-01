import type { Item, ListEntry, Reading, ReadingList } from '../../model/types.ts'

/** What a list's entry is of, as the library has it now. */
export interface Listed {
  entry: ListEntry
  title: string
  by?: string
  item?: Item
  reading?: Reading
  /** Ticked off here, or a book that's finished. */
  read: boolean
}

export function listed(
  entry: ListEntry,
  getItem: (id: string) => Item | undefined,
  getReading: (id: string) => Reading | undefined,
): Listed {
  const item = entry.itemId ? getItem(entry.itemId) : undefined
  const reading = entry.readingId ? getReading(entry.readingId) : undefined
  return {
    entry,
    title: item?.title ?? reading?.title ?? entry.title,
    by: reading?.by ?? entry.by,
    item,
    reading,
    read: Boolean(entry.done) || item?.status === 'done',
  }
}

/** The list's places in order: before any section (undefined), then each section's ID. */
const places = (list: ReadingList) => [undefined, ...list.sections.map((s) => s.id)]

export const entriesIn = (list: ReadingList, section: string | undefined) =>
  list.entries.filter((e) => e.section === section)

/** Every entry in the order it's read. */
export const inOrder = (list: ReadingList) => places(list).flatMap((p) => entriesIn(list, p))

/** Moves an entry one place up or down, into the section before or after at the end of its own. */
export function moveEntry(list: ReadingList, id: string, by: -1 | 1): ListEntry[] {
  const groups = places(list).map((p) => entriesIn(list, p))
  const g = groups.findIndex((entries) => entries.some((e) => e.id === id))
  if (g < 0) return list.entries
  const from = groups[g]
  const at = from.findIndex((e) => e.id === id)
  const [entry] = from.splice(at, 1)
  const to = at + by
  const next = groups[g + by]
  if (to >= 0 && to <= from.length) from.splice(to, 0, entry)
  else if (!next) from.splice(at, 0, entry)
  else {
    const moved = { ...entry, section: places(list)[g + by] }
    if (by < 0) next.push(moved)
    else next.unshift(moved)
  }
  return groups.flat()
}

/** Puts an entry at the end of a section. */
export function putIn(list: ReadingList, id: string, section: string | undefined): ListEntry[] {
  const entry = list.entries.find((e) => e.id === id)
  if (!entry || entry.section === section) return list.entries
  return [...list.entries.filter((e) => e.id !== id), { ...entry, section }]
}

/** Swaps something with its neighbour, by ID. */
export function shift<T extends { id: string }>(all: T[], id: string, by: -1 | 1): T[] {
  const at = all.findIndex((x) => x.id === id)
  const to = at + by
  if (at < 0 || to < 0 || to >= all.length) return all
  const out = [...all]
  ;[out[at], out[to]] = [out[to], out[at]]
  return out
}
