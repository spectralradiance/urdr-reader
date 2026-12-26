import type { Library } from '../../library/library.ts'
import type { Item, Person, QuoteOwner } from '../../model/types.ts'
import { bare, type FoundQuote } from '../../sources/wikiquote.ts'

/** Somewhere a quote can be kept: a book or person here, or someone still to be added. */
export type Place =
  | { key: string; label: string; detail: string; owner: QuoteOwner; item?: Item; person?: Person }
  | { key: string; label: string; detail: string; owner?: undefined; newName: string }

const titles = (item: Item) => [bare(item.title), bare(item.title.split(':')[0]!)]

export function itemPlace(library: Library, item: Item): Place {
  const names = library.creditsOf(item).map((c) => c.person.name)
  return {
    key: `item/${item.id}`,
    label: item.title,
    detail: ['Book', names.join(', ')].filter(Boolean).join(' · '),
    owner: { kind: 'item', id: item.id },
    item,
  }
}

export const personPlace = (person: Person): Place => ({
  key: `person/${person.id}`,
  label: person.name,
  detail: 'Author',
  owner: { kind: 'person', id: person.id },
  person,
})

export const newPlace = (name: string): Place => ({
  key: `new/${name}`,
  label: name,
  detail: 'Add as an author',
  newName: name,
})

const books = (library: Library) => library.allItems().filter((i) => i.type !== 'album')
const byName = (library: Library, name: string) =>
  library.people().find(({ person }) => bare(person.name) === bare(name))?.person

/** Where a found quote most likely belongs, best first. */
export function suggestPlaces(library: Library, found: FoundQuote): Place[] {
  const { speaker, headings, page, source = '' } = found
  const works = new Set([...headings, page].map(bare).filter(Boolean))
  const cited = ` ${bare(source)} `
  const isBy = (item: Item) =>
    speaker !== undefined &&
    library.creditsOf(item).some((c) => bare(c.person.name) === bare(speaker))

  const matching = books(library).filter((item) => {
    const names = titles(item)
    if (names.some((t) => works.has(t))) return !speaker || isBy(item)
    // A title inside a longer citation counts only for that author's own book.
    return isBy(item) && names.some((t) => t.length > 3 && cited.includes(` ${t} `))
  })
  const out = matching.map((item) => itemPlace(library, item))
  if (speaker) {
    const known = byName(library, speaker)
    out.push(known ? personPlace(known) : newPlace(speaker))
  } else
    for (const item of matching)
      for (const { person } of library.creditsOf(item)) out.push(personPlace(person))
  // Misattributed words aren't the person's own, but it's still where to keep them if anywhere.
  return [...new Map(out.map((p) => [p.key, p])).values()].slice(0, 6)
}

/** Books and people whose name has these words. */
export function searchPlaces(library: Library, typed: string): Place[] {
  const asked = bare(typed)
  if (!asked) return []
  const people = library
    .authors()
    .filter(({ person }) => bare(person.name).includes(asked))
    .map(({ person }) => personPlace(person))
  const items = books(library)
    .filter((item) => bare(item.title).includes(asked))
    .map((item) => itemPlace(library, item))
  const all = [...people.slice(0, 5), ...items.slice(0, 8)]
  return byName(library, typed) ? all : [...all, newPlace(typed.trim())]
}

const MAX_LOCATION = 200

/** What to note about where it's from, leaving out what the place itself already says. */
export function locationFor(found: FoundQuote, place: Place): string | undefined {
  const own = 'item' in place && place.item ? titles(place.item) : [bare(place.label)]
  const said = (s: string) => own.includes(bare(s))
  // With nobody named, the page is about a work, so it says which.
  const work = found.speaker ? [] : [found.page]
  const headings = [...work, ...found.headings].filter((h) => !said(h) && !/^.$|^\W*$/.test(h))
  const source = found.source && !said(found.source) ? found.source.replace(/\n/g, ' ') : undefined
  // The source usually names the work the heading does.
  const kept = headings.filter((h) => !source || !bare(source).includes(bare(h)))
  const text = [...kept, source].filter(Boolean).join(', ')
  return text.length > MAX_LOCATION ? `${text.slice(0, MAX_LOCATION - 1)}…` : text || undefined
}
