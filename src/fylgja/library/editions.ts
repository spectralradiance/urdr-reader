import { useMemo } from 'react'
import { useCatalog } from '../../books/hosted.ts'
import type { CatalogEntry } from '../../books/types.ts'
import { authorName, shortTitle } from '../../lib/format.ts'
import { useItems } from './LibraryContext.tsx'
import type { ItemRow } from './sqlIndex.ts'

/**
 * The same work under different covers: the user's *Iliad* on a shelf at home, and the free one
 * Urdr can open. They stay two editions, but each knows of the other.
 */
export interface Editions {
  /** A library book's free edition, unless the free edition is the book itself. */
  freeFor: Map<string, CatalogEntry>
  /** A free book's own page in the library. */
  pageOf: Map<string, ItemRow>
  /** The user's other editions of a free book. */
  othersOf: Map<string, ItemRow[]>
}

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** The title without its subtitle or a leading article. */
const work = (title: string) =>
  plain(shortTitle(title).split(/[:;/(]/)[0]).replace(/^(the|a|an) /, '')
const surname = (name: string) => plain(name).split(' ').at(-1) ?? ''

export function matchEditions(books: readonly CatalogEntry[], items: readonly ItemRow[]): Editions {
  const found: Editions = { freeFor: new Map(), pageOf: new Map(), othersOf: new Map() }
  const byWork = new Map<string, ItemRow[]>()
  const ids = new Set(books.map((b) => b.id))
  for (const item of items) {
    if (item.type !== 'book') continue
    if (item.readerId && ids.has(item.readerId)) found.pageOf.set(item.readerId, item)
    const key = work(item.title)
    byWork.set(key, [...(byWork.get(key) ?? []), item])
  }
  for (const book of books) {
    const authors = new Set(book.authors.map((a) => surname(authorName(a))))
    const others = (byWork.get(work(book.title)) ?? []).filter(
      (item) =>
        item.readerId !== book.id &&
        // Old epics often have no author given, on one side or the other.
        (!authors.size || !item.people.length || item.people.some((p) => authors.has(surname(p)))),
    )
    if (others.length) found.othersOf.set(book.id, others)
    for (const item of others) found.freeFor.set(item.id, book)
  }
  return found
}

export function useEditions(): Editions {
  const { data } = useCatalog()
  const items = useItems()
  return useMemo(() => matchEditions(data?.books ?? [], items), [data, items])
}
