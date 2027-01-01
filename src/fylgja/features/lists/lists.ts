import { copyFiltersOf } from '../../library/copies.ts'
import type { Library } from '../../library/library.ts'
import type {
  ArticleStage,
  Item,
  ListEntry,
  ListSection,
  Reading,
  ReadingList,
} from '../../model/types.ts'
import { isIn, leafOf, resourcesIn, type Resource } from '../topics/topics.ts'

/** What a list's stage is called, in the order lists are shown. Most have none. */
export const STAGES: { stage?: ArticleStage; heading: string; choice: string }[] = [
  { heading: 'For reading', choice: 'No' },
  { stage: 'writing', heading: 'For writing now', choice: 'Yes, and I’m writing it' },
  { stage: 'idea', heading: 'For writing one day', choice: 'Yes, an idea for now' },
  { stage: 'written', heading: 'For what’s written', choice: 'Yes, and it’s written' },
]

/** A link, if it's to a website. */
export const webAddress = (link: string | undefined) =>
  link && /^https?:\/\//i.test(link) && URL.canParse(link) ? link : undefined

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

/**
 * How many of the books on a list the user has, each counted once however often it's on it. A book
 * that isn't a library item is one they have when there's a saved copy of it.
 */
export function booksOwned(works: readonly Pick<Listed, 'item' | 'reading'>[]) {
  const books = new Map<string, boolean>()
  for (const { item, reading } of works)
    if (item?.type === 'book') books.set(item.id, copyFiltersOf(item).includes('have'))
    else if (!item && reading?.kind === 'Book') books.set(reading.id, Boolean(reading.file))
  return { books: books.size, owned: [...books.values()].filter(Boolean).length }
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

/** What else there is under each section's topic, apart from what's on the list already. */
export function alsoUnder(
  library: Library,
  list: ReadingList,
): (section: ListSection) => Resource[] {
  const on = new Set(list.entries.flatMap((e) => [e.itemId, e.readingId]))
  const groups = new Set(list.sections.flatMap((s) => (s.topic ? [s.topic.group] : [])))
  const all = new Map(
    [...groups].map((g) => [g, resourcesIn(library, g).filter((r) => !on.has(r.id))]),
  )
  return ({ topic }) =>
    topic ? (all.get(topic.group) ?? []).filter((r) => isIn(r, topic.name)) : []
}

/** Resources under the topics within a topic. One in two of them is in both places. */
export function parted(all: Resource[], topic: string, options: readonly string[]) {
  const within = options.filter((o) => o !== topic && isIn({ topics: [o] }, topic))
  const parts = within
    .map((name) => ({ name: leafOf(name), items: all.filter((r) => isIn(r, name)) }))
    .filter((p) => p.items.length > 0)
  const rest = all.filter((r) => !within.some((name) => isIn(r, name)))
  return rest.length > 0 ? [{ name: '', items: rest }, ...parts] : parts
}

/** Readings that neither a list nor a topic a list draws on would lead to, by title. */
export function onNoList(library: Library): Reading[] {
  const lists = library.lists()
  const on = new Set(lists.flatMap((l) => l.entries.map((e) => e.readingId)))
  const topics = lists.flatMap((l) => l.sections.flatMap((s) => (s.topic ? [s.topic] : [])))
  return library
    .readings()
    .filter(
      (r) =>
        !on.has(r.id) && !topics.some((t) => isIn({ topics: r.fields?.[t.group] ?? [] }, t.name)),
    )
}
