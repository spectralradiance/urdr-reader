import { compareNames, fold, type Album } from './collection.ts'
import { isNobody } from './genres.ts'
import { nameKey } from './merge.ts'

export interface ArtistAlbums<T extends Album> {
  key: string
  name: string
  /** What they're found under: a letter, or "#" for anything else. */
  letter: string
  albums: T[]
}

/** Albums under who made them, A to Z, oldest first; those of many artists or none come last. */
export function byArtist<T extends Album>(albums: readonly T[]): ArtistAlbums<T>[] {
  const artists = new Map<string, T[]>()
  for (const a of albums) {
    const key = nameKey(a.artist)
    const theirs = artists.get(key)
    if (theirs) theirs.push(a)
    else artists.set(key, [a])
  }
  return [...artists]
    .map(([key, theirs]) => {
      const { artist: name } = theirs[0]
      const first = fold(name.replace(/^the\s+/i, ''))[0]?.toUpperCase() ?? ''
      return {
        key,
        name,
        letter: !isNobody(name) && /[A-Z]/.test(first) ? first : '#',
        albums: theirs.toSorted((a, b) => (a.year ?? 9999) - (b.year ?? 9999)),
      }
    })
    .toSorted(
      (a, b) =>
        Number(isNobody(a.name)) - Number(isNobody(b.name)) ||
        Number(a.letter === '#') - Number(b.letter === '#') ||
        compareNames(a.name, b.name),
    )
}
