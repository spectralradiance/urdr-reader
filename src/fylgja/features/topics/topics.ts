import type { Library } from '../../library/library.ts'
import type { Reading } from '../../model/types.ts'

/** Between a topic and one within it, in a category's name: "Water › Salt Water". */
export const WITHIN = ' › '

export const topOf = (name: string) => name.split(WITHIN)[0]!
export const leafOf = (name: string) => name.split(WITHIN).at(-1)!

export interface Topic {
  name: string
  /** Whole names of the topics within it. */
  within: string[]
}

/** A group's categories as topics, in the group's own order. */
export function topicTree(options: readonly string[]): Topic[] {
  const out = new Map<string, Topic>()
  for (const name of options) {
    const top = topOf(name)
    if (!out.has(top)) out.set(top, { name: top, within: [] })
    if (name !== top) out.get(top)!.within.push(name)
  }
  return [...out.values()]
}

/** One thing to read, hear or watch: a book in the library, or a reading. */
export interface Resource {
  id: string
  title: string
  by?: string
  kind: string
  link?: string
  file?: string
  about?: string
  topics: string[]
  /** Set for something in the library, which has a page of its own. */
  ofLibrary?: true
}

const ITEM_KIND = { book: 'Book', album: 'Album', movie: 'Film' }
export const OTHER_KIND = 'Other'

/** Everything with a topic in this group, by title. */
export function resourcesIn(library: Library, fieldId: string): Resource[] {
  const people = new Map(library.items().map((r) => [r.id, r.people.join(', ')]))
  return [
    ...library.itemsIn(fieldId).map((i): Resource => ({
      id: i.id,
      title: i.title,
      by: people.get(i.id) || undefined,
      kind: ITEM_KIND[i.type],
      link: i.link,
      about: i.notes,
      topics: i.fields![fieldId]!,
      ofLibrary: true,
    })),
    ...library
      .readings()
      .filter((r) => r.fields?.[fieldId]?.length)
      .map((r) => ofReading(r, r.fields![fieldId]!)),
  ].toSorted((a, b) => a.title.localeCompare(b.title))
}

/** Readings in none of the groups there are, as when their only topic was deleted, by title. */
export function withoutTopic(library: Library): Resource[] {
  const groups = library.fields()
  return library
    .readings()
    .filter((r) => !groups.some((g) => r.fields?.[g.id]?.length))
    .map((r) => ofReading(r, []))
}

const ofReading = (
  { id, title, by, kind, link, file, about }: Reading,
  topics: string[],
): Resource => ({ id, title, by, kind: kind ?? OTHER_KIND, link, file, about, topics })

const NAME = /^(?!The )\p{Lu}\S*(\s+\p{Lu}\S*)+$/u

/**
 * The people in a credit written as prose: "Karen Washington, on Green Dreamer" is Karen Washington.
 * What doesn't come apart into names, such as "Center for Humans and Nature", stays whole.
 */
export function peopleIn(by: string): string[] {
  const [first, ...rest] = by.replace(/^eds?\. /, '').split(/,\s+(?:and\s+)?|\s+(?:and|&)\s+/)
  const end = rest.findIndex((part) => !NAME.test(part))
  if (/ for /.test(first) || (end >= 0 && !by.includes(','))) return [by]
  return [first, ...(end < 0 ? rest : rest.slice(0, end))]
}

/** In the topic itself, or in one within it. */
export const isIn = (resource: Resource, topic: string) =>
  resource.topics.some((t) => t === topic || t.startsWith(topic + WITHIN))

export const matches = (r: Resource, text: string) => {
  const words = text.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const all = [r.title, r.by, r.about, r.kind, ...r.topics].join(' ').toLocaleLowerCase()
  return words.every((w) => all.includes(w))
}
