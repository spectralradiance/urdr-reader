import type { Album } from './collection.ts'
import { nameKey, type Entry } from './merge.ts'

export const OTHER = 'Other'

/** Words files use where a genre should be. */
const VAGUE = /^(other|unknown|<unknown>|unbekannt|genre|misc|music|unclassifiable|other; ?misc)$/i

const METAL = /metal|grindcore|crust|djent|deathcore|sludge|\bdoom|\bviking|\bpagan\b|\bdeath\b/
const NO_METAL = /^(?!.*(metal|\bdoom|\bblack\b))/

/**
 * Files name hundreds of genres, often several at once and each spelled several ways. These are
 * the shelves they go on: the first one that fits, so the more particular come before the general.
 */
const SHELVES: [name: string, fits: RegExp, also?: RegExp][] = [
  // Beside metal, these only say what kind of metal it is.
  ['Neofolk', /neo.?folk|(dark|apocalyptic|martial) folk/, NO_METAL],
  ['Dungeon Synth', /(dungeon|fantasy).?synth/, NO_METAL],
  ['Folk, Pagan & Viking Metal', /folk|viking|celtic|gaelic|heathen|pagan(?! black)/, METAL],
  ['Black Metal', /black/, /metal|drone|atmospheric|doom|crust/],
  ['Metalcore & Hardcore', /metal ?core|deathcore|hardcore|rapcore|\bcrust|djent/],
  ['Melodic Death Metal', /melodic.*death|death.*melodic/],
  ['Death Metal', /\bdeath\b/],
  ['Doom & Sludge', /\bdoom|sludge/],
  ['Thrash Metal', /thrash/],
  ['Progressive & Post-Metal', /progressive|post|math/, /metal/],
  ['Metal', /metal/],
  ['Soundtracks & Games', /sound ?track|\bscore\b|\bgames?\b|\bbgm\b|\banime\b|\bost\b/],
  ['Chiptune', /chip|\b8.?bit|spectrum/],
  ['Christmas', /christmas|\bxmas\b|holiday/],
  ['Comedy', /comedy|humou?r|spoken/],
  [
    'Classical',
    /classical|klassi|baroque|romantic|ballet|opera|medieval|renaissance|minimalism|piano|religieuse|symphony/,
  ],
  ['Hip-Hop & Trip-Hop', /(hip|trip).?hop|\brap\b|turntabl/],
  ['IDM', /\bidm\b|glitch|leftfield/],
  ['Drum & Bass and Dubstep', /drum.{1,5}bass|dubstep|jungle|break ?beat|complextro/],
  ['New Age & Meditation', /new ?age|medita|spiritual|flute|healing|easy listening/],
  ['Ambient', /ambien|drone|downtempo|noise/],
  ['Acid, House & Techno', /\bacid\b|house|techno|trance|\bdance\b|\bebm\b|\belectro\b/],
  ['Jazz & Blues', /jazz|blues|funk|\bsoul\b|r&b/],
  ['Folk & World', /folk|celtic|world|ethni|tribal|country/],
  ['Rock & Alternative', /rock|altern|punk|indie|\bemo\b|shoegaze|gothic|grunge/],
  ['Electronic', /electr?onic|abstract|minimal|experimental|avant.?garde|lo-?fi/],
  ['Pop', /pop\b/],
]

/** Every shelf there is without the user's own. */
export const SHELF_NAMES = SHELVES.map(([name]) => name)

export const isMetalGenre = (genre: string) => METAL.test(genre.toLowerCase())

/** The shelf a genre goes on, or null when it says nothing. */
export function shelfOf(genre: string): string | null {
  const text = genre.trim().toLowerCase()
  if (!text || VAGUE.test(text)) return null
  return (
    SHELVES.find(([, fits, also]) => fits.test(text) && (!also || also.test(text)))?.[0] ?? null
  )
}

/**
 * The first genre in the list MP3 tags once chose from, so it's what many songs say whose genre
 * nobody chose. Alone it counts only when nothing else tells.
 */
const isUnset = (genre: string) => /^\s*(\(0\)\s*)?blues\s*$/i.test(genre)

const artistOf = (a: Album) => (isNobody(a.artist) ? '' : nameKey(a.artist))

/** The most frequent of some values. */
function most(values: Iterable<string | null | undefined | false>): string | null {
  const counts = new Map<string, number>()
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** The folders an album is in, nearest first, without the one right above it: often its artist's. */
const above = (path: string) => {
  const folders = path.split('/').slice(0, -2)
  return folders.filter((_, i) => i === 0 || i < folders.length - 1).toReversed()
}

/** Names that stand for many artists or none, who have no genre in common. */
export const isNobody = (artist: string) =>
  /^(various( artists?)?|unknown( artist)?|va|soundtrack|ost)$/i.test(artist.trim())

/** How many albums that say nothing one that does can speak for, when a folder says otherwise. */
const SPEAKS_FOR = 4

/**
 * The shelf of every album, by its key. What its songs say comes first; then what the artist's
 * other albums are, if enough of them say; then a folder named after a genre.
 *
 * `chosen` has the genres the user gave artists, by `nameKey`. Their albums go nowhere else: on the
 * one their songs name if it's among them, and otherwise on the first.
 */
export function albumGenres(
  albums: readonly Entry[],
  chosen: ReadonlyMap<string, readonly string[]> = new Map(),
): Map<string, string> {
  const said = new Map<string, string>()
  const byArtist = new Map<string, { said: string[]; silent: number }>()
  for (const a of albums) {
    const shelf = most([
      ...a.tracks.map((t) => t.genre && !isUnset(t.genre) && shelfOf(t.genre)),
      ...(a.tracks.length ? [] : (a.kept?.tags ?? []).map(shelfOf)),
    ])
    if (shelf) said.set(a.key, shelf)
    const name = artistOf(a)
    if (!name) continue
    const artist = byArtist.get(name) ?? { said: [], silent: 0 }
    byArtist.set(name, artist)
    if (shelf) artist.said.push(shelf)
    else artist.silent++
  }
  const guess = (a: Entry): string => {
    const artist = byArtist.get(artistOf(a))
    const theirs = most(artist?.said ?? [])
    const folder = a.tracks.length
      ? above(a.tracks[0].path)
          .map(shelfOf)
          .find((s) => s)
      : undefined
    const enough = artist && artist.said.length * SPEAKS_FOR >= artist.silent
    const found = enough ? (theirs ?? folder) : (folder ?? theirs)
    return found ?? most(a.tracks.map((t) => t.genre && shelfOf(t.genre))) ?? OTHER
  }
  return new Map(
    albums.map((a) => {
      const own = said.get(a.key)
      const theirs = chosen.get(artistOf(a))
      if (theirs?.length) return [a.key, theirs.find((g) => g === own) ?? theirs[0]]
      return [a.key, own ?? guess(a)]
    }),
  )
}

/** What an artist plays most, by the shelves their albums are on. */
export function artistGenres(
  albums: readonly Entry[],
  genres: ReadonlyMap<string, string>,
): Map<string, string> {
  const shelves = new Map<string, (string | undefined)[]>()
  for (const a of albums) {
    const all = shelves.get(nameKey(a.artist)) ?? []
    shelves.set(nameKey(a.artist), all)
    all.push(genres.get(a.key))
  }
  return new Map([...shelves].map(([name, all]) => [name, most(all) ?? OTHER]))
}

/** Albums on their shelves, the fullest first and the unsorted last. */
export function byGenre<T extends Album>(
  albums: readonly T[],
  genres: ReadonlyMap<string, string>,
): { name: string; albums: T[] }[] {
  const shelves = new Map<string, T[]>()
  for (const a of albums) {
    const name = genres.get(a.key) ?? OTHER
    const shelf = shelves.get(name)
    if (shelf) shelf.push(a)
    else shelves.set(name, [a])
  }
  return [...shelves]
    .map(([name, on]) => ({ name, albums: on }))
    .toSorted(
      (a, b) =>
        Number(a.name === OTHER) - Number(b.name === OTHER) || b.albums.length - a.albums.length,
    )
}
