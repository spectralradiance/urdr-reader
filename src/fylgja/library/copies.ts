import { isLocalBook } from '../../books/local.ts'
import type { Item } from '../model/types.ts'

/**
 * What a copy of a book is: on paper, or a file, and if so where it's kept. Nobody has to say so:
 * it's read from the categories that name a place, such as "Kobo", "Google Play main account" or
 * "Print: Poetry shelf", and from whether the book has a file of the user's own in the reader.
 */
export const COPY_KINDS = ['physical', 'google-play', 'kobo', 'local', 'drive'] as const
export type CopyKind = (typeof COPY_KINDS)[number]

/**
 * What books can be filtered by, each followed by the ones within it: the copies there are, where
 * `digital` is any kind but the physical one, then the books with no file of the user's own in the
 * reader, by what there is instead.
 */
export const COPY_FILTERS = [
  'have',
  'physical',
  'digital',
  'google-play',
  'kobo',
  'local',
  'drive',
  'need-local',
  'paper-only',
  'elsewhere',
  'none',
] as const
export type CopyFilter = (typeof COPY_FILTERS)[number]

export interface Copy {
  kind: CopyKind
  /** The categories that say so, such as the shelf or the account. */
  places: string[]
}

// Only at the start, so "Need local copy" or a category about printing isn't taken for a copy.
const PLACES: [RegExp, CopyKind][] = [
  [/^(print|paper|physical)(:|$| cop(y|ies)\b| books?\b)/i, 'physical'],
  [/^google play\b/i, 'google-play'],
  [/^kobo\b/i, 'kobo'],
  [/^(google )?drive(:|$)/i, 'drive'],
]
/** A sample isn't a copy of the book. */
const SAMPLE = /\bsamples?$/i

/** The copies of a book there are, physical first. None for an album or a film. */
export function copiesOf(item: Pick<Item, 'type' | 'fields' | 'tags' | 'externalIds'>): Copy[] {
  if (item.type !== 'book') return []
  const found = new Map<CopyKind, string[]>()
  for (const name of [...item.tags, ...Object.values(item.fields ?? {}).flat()]) {
    const kind = PLACES.find(([at]) => at.test(name.trim()))?.[1]
    if (kind && !SAMPLE.test(name.trim())) found.set(kind, [...(found.get(kind) ?? []), name])
  }
  // A free book Urdr hosts is there to read, but isn't a copy of the user's.
  if (item.externalIds.urdr && isLocalBook(item.externalIds.urdr)) {
    found.set('local', [])
    // The file in Urdr is the one from Drive: one copy, and this is the nearer.
    found.delete('drive')
  }
  return COPY_KINDS.flatMap((kind) => {
    const places = found.get(kind)
    return places ? [{ kind, places }] : []
  })
}

/** The filters a book's copies come under, each once. */
export function copyFilters(copies: readonly Copy[]): CopyFilter[] {
  const kinds = copies.map((c) => c.kind)
  return kinds.some((k) => k !== 'physical') ? ['digital', ...kinds] : kinds
}

/**
 * Every filter a book comes under, for the copies it has and for the one it wants. A book marked as
 * owned is one the user has, even where nothing says what the copy is.
 */
export function copyFiltersOf(
  item: Parameters<typeof copiesOf>[0] & Pick<Item, 'ownership'>,
): CopyFilter[] {
  if (item.type !== 'book') return []
  const copies = copiesOf(item)
  const filters = copyFilters(copies)
  const have = copies.length > 0 || item.ownership === 'owned'
  const out: CopyFilter[] = have ? ['have', ...filters] : ['none']
  if (!filters.includes('local')) {
    out.push('need-local')
    if (filters.includes('digital')) out.push('elsewhere')
    else if (filters.includes('physical')) out.push('paper-only')
  }
  return out
}
