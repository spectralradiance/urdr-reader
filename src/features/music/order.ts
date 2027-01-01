import { nameKey, titleKeys, type Entry } from './merge.ts'
import type { Listen } from './types.ts'

const named = (artist: string, title: string) => `${nameKey(artist)}\n${titleKeys(title)[0]}`

/** When each album was last heard, by its key. */
export function lastPlayed(
  albums: readonly Entry[],
  listens: readonly Pick<Listen, 'at' | 'path' | 'artist' | 'albumArtist' | 'album'>[],
): Map<string, string> {
  const byPath = new Map<string, string>()
  const byName = new Map<string, string>()
  for (const a of albums) {
    for (const t of a.tracks) byPath.set(t.path, a.key)
    byName.set(named(a.artist, a.title), a.key)
  }
  const last = new Map<string, string>()
  for (const l of listens) {
    // A file that has since been moved or deleted is known by its names.
    const key = byPath.get(l.path) ?? byName.get(named(l.albumArtist || l.artist, l.album))
    if (key && l.at > (last.get(key) ?? '')) last.set(key, l.at)
  }
  return last
}

/** The last heard first; then those never heard here, the liked ones before the others. */
export const recentFirst = (albums: readonly Entry[], last: ReadonlyMap<string, string>) =>
  albums.toSorted((a, b) => {
    const [x, y] = [last.get(a.key) ?? '', last.get(b.key) ?? '']
    if (x !== y) return x < y ? 1 : -1
    return Number(b.kept?.liked ?? false) - Number(a.kept?.liked ?? false)
  })

/** A number that looks random, but is always the same for the same words. */
function scrambled(words: string): number {
  let h = 2166136261
  for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/** A random order, which the same seed gives again. */
export const mixed = (albums: readonly Entry[], seed: string) =>
  albums
    .map((album) => ({ album, place: scrambled(`${seed}\n${album.key}`) }))
    .toSorted((a, b) => a.place - b.place)
    .map(({ album }) => album)
