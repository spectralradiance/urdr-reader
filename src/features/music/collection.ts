import type { Listen, MusicStatus, SavedMusic, Track } from './types.ts'

/** The desktop app's side of the music library (desktop/music.ts). */

export interface Album {
  key: string
  title: string
  artist: string
  year?: number
  tracks: Track[]
}

const encoded = (t: Track) => t.path.split('/').map(encodeURIComponent).join('/')
export const trackUrl = (t: Track) => `/music/file/${encoded(t)}`
export const coverUrl = (t: Track) => `/music/cover/${encoded(t)}`

async function ask(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, headers: { 'x-urdr': '1' } })
  if (!response.ok) throw new Error(await response.text())
  return response
}

export const musicStatus = async () => (await (await ask('/music')).json()) as MusicStatus
export const allTracks = async () => (await (await ask('/music/tracks')).json()) as Track[]
export const startScan = async () =>
  (await (await ask('/music/scan', { method: 'POST' })).json()) as MusicStatus
export const findCovers = async () =>
  (await (await ask('/music/covers', { method: 'POST' })).json()) as MusicStatus
export const chooseFolder = async () =>
  (await (await ask('/music/folder', { method: 'POST' })).json()) as MusicStatus
export const savedMusic = async () => (await (await ask('/music/saved')).json()) as SavedMusic
export const putSavedMusic = (saved: SavedMusic) =>
  ask('/music/saved', { method: 'PUT', body: JSON.stringify(saved) })

/** Every hearing on this computer, oldest first. */
export const allListens = async () => (await (await ask('/music/listens')).json()) as Listen[]
export const addListens = (listens: Listen[]) =>
  ask('/music/listens', { method: 'POST', body: JSON.stringify(listens) })

const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare

/** "CD1" and "Disc 2" folders are parts of the album in the folder above. */
const albumFolder = (path: string) =>
  path
    .split('/')
    .slice(0, -1)
    .join('/')
    .replace(/\/(cd|dis[ck])[ _-]?\d+[^/]*$/i, '')

/** An album's name may say which disc it is, as in "Night (cd1)". */
const DISC = /\s*[([]\s*(?:cd|dis[ck])\s*(\d+)\s*[)\]]\s*$/i
const discOf = (t: Track) => Number(DISC.exec(t.album)?.[1] ?? t.disc ?? 1)

/**
 * Songs as albums. Songs belong together when they share a folder and an album name, so two copies
 * of an album in different folders stay apart, and a compilation stays whole.
 */
export function toAlbums(tracks: readonly Track[]): Album[] {
  const groups = new Map<string, Track[]>()
  for (const t of tracks) {
    const key = `${albumFolder(t.path)}\n${t.album.replace(DISC, '').toLowerCase()}`
    const group = groups.get(key)
    if (group) group.push(t)
    else groups.set(key, [t])
  }
  return [...groups]
    .map(([key, songs]) => {
      const artists = new Set(songs.map((t) => t.albumArtist || t.artist).filter(Boolean))
      return {
        key,
        title: songs[0].album.replace(DISC, '') || 'Unknown album',
        artist:
          artists.size === 0
            ? 'Unknown artist'
            : artists.size === 1
              ? [...artists][0]
              : 'Various artists',
        year: songs.find((t) => t.year)?.year,
        tracks: songs.toSorted(
          (a, b) =>
            discOf(a) - discOf(b) ||
            (a.track ?? 9999) - (b.track ?? 9999) ||
            compare(a.path, b.path),
        ),
      }
    })
    .toSorted(compareAlbums)
}

const sortName = (name: string) => name.replace(/^the\s+/i, '')

export const compareNames = (a: string, b: string) => compare(sortName(a), sortName(b))

export const compareAlbums = (a: Album, b: Album) =>
  compareNames(a.artist, b.artist) || compare(a.title, b.title)

/** The folders right inside the music folder, or inside its only one: often the user's genres. */
export function topFolders(tracks: readonly Track[]): string[] {
  let prefix = ''
  for (;;) {
    const found = new Set<string>()
    let loose = false
    for (const { path } of tracks) {
      if (!path.startsWith(prefix)) continue
      const slash = path.indexOf('/', prefix.length)
      if (slash < 0) loose = true
      else found.add(path.slice(0, slash + 1))
    }
    if (found.size === 1 && !loose) {
      prefix = [...found][0]
      continue
    }
    return [...found].toSorted(compare)
  }
}

export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Songs with every word of the search somewhere in their name, artist, album or genre. */
export function searchTracks(tracks: readonly Track[], query: string): Track[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return [...tracks]
  return tracks.filter((t) => {
    const text = fold(`${t.title} ${t.artist} ${t.albumArtist ?? ''} ${t.album} ${t.genre ?? ''}`)
    return words.every((w) => text.includes(w))
  })
}

export type TrackSort = 'title' | 'artist' | 'album' | 'newest'
export function sortTracks(tracks: Track[], by: TrackSort): Track[] {
  if (by === 'newest') return tracks.toSorted((a, b) => b.mtime - a.mtime)
  return tracks.toSorted((a, b) => compare(a[by], b[by]) || compare(a.path, b.path))
}

export const clock = (seconds: number) => {
  const s = Math.floor(seconds)
  const minutes = Math.floor(s / 60)
  const rest = String(s % 60).padStart(2, '0')
  return minutes < 60
    ? `${minutes}:${rest}`
    : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${rest}`
}
