import { compareAlbums, fold, type Album } from './collection.ts'

/** An album kept in the library: one the user loves, wants or added from Bandcamp. */
export interface KeptAlbum {
  id: string
  title: string
  artist: string
  year?: number
  coverUrl?: string
  /** Its ID and page on Bandcamp, when it was added from there. */
  bandcamp?: { id: string; url: string }
  liked: boolean
  /** What the user has filed it under. */
  tags: string[]
}

/** An album in the music folder, in the library, or in both. */
export interface Entry extends Album {
  kept?: KeptAlbum
}

/** What each Cyrillic letter is in Latin ones; two of them are silent. */
const LATIN = new Map(
  'а a,б b,в v,г g,ґ g,д d,е e,є ye,ж zh,з z,и i,і i,к k,л l,м m,н n,о o,п p,р r,с s,т t,у u,ф f,х kh,ц ts,ч ch,ш sh,щ shch,ъ ,ы y,ь ,э e,ю yu,я ya'
    .split(',')
    .map((pair) => pair.split(' ') as [string, string]),
)

/**
 * How a name is compared: no accents, brackets, punctuation or leading article, and in Latin
 * letters, so that Аркона is Arkona.
 */
export const nameKey = (name: string) => {
  const key = fold(name)
    .replace(/[а-яєіґ]/g, (c) => LATIN.get(c) ?? c)
    .replace(/[([{].*?[)\]}]/g, ' ')
    .replace(/&/g, ' and ')
    .trim()
    .replace(/^(the|an?)\s+/, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
  // A name that is nothing but brackets or signs, such as "( )", is compared as written.
  return key || fold(name).trim()
}

/** An album's name without what files add to it, and that name again without a subtitle. */
export function titleKeys(title: string): [string, string] {
  const bare = fold(title)
    .replace(/[([{].*?[)\]}]/g, ' ')
    .replace(/[\s,-]+(ep|cd|lp|ost|(cd|dis[ck])\s*\d+)\s*$/, '')
  const full = nameKey(bare.trim() ? bare : title)
  return [full, nameKey(bare.split(/:\s/)[0]) || full]
}

export const sameTitle = (a: [string, string], b: [string, string]) =>
  a[0] === b[0] || a[0] === b[1] || a[1] === b[0]

/** Songs' albums and the library's, with each that is in both shown once. */
export function mergeAlbums(albums: readonly Album[], kept: readonly KeptAlbum[]): Entry[] {
  const entries: Entry[] = albums.map((a) => ({ ...a }))
  const byArtist = new Map<string, { entry: Entry; keys: [string, string] }[]>()
  /** Artists as the music folder spells them. */
  const spelled = new Map<string, string>()
  for (const entry of entries) {
    spelled.set(nameKey(entry.artist), spelled.get(nameKey(entry.artist)) ?? entry.artist)
    const names = new Set(
      // The folders it's in too: songs may name a person where the folder names their band.
      [
        entry.artist,
        ...entry.tracks.flatMap((t) => [
          t.artist,
          t.albumArtist ?? '',
          ...t.path.split('/').slice(0, -1).slice(-2),
        ]),
      ]
        .filter(Boolean)
        .map(nameKey),
    )
    const keys = titleKeys(entry.title)
    for (const name of names) {
      const list = byArtist.get(name)
      if (list) list.push({ entry, keys })
      else byArtist.set(name, [{ entry, keys }])
    }
  }
  for (const k of kept) {
    const keys = titleKeys(k.title)
    // Every copy of it, when there are several in the folder.
    const here = (byArtist.get(nameKey(k.artist)) ?? []).filter((a) => sameTitle(a.keys, keys))
    const exact = here.filter((a) => a.keys[0] === keys[0])
    for (const { entry } of exact.length ? exact : here) entry.kept ??= k
    if (!here.length)
      entries.push({
        key: `item:${k.id}`,
        title: k.title,
        artist: spelled.get(nameKey(k.artist)) ?? (k.artist || 'Unknown artist'),
        year: k.year,
        tracks: [],
        kept: k,
      })
  }
  return entries.toSorted(compareAlbums)
}
