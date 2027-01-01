/** A song in the music folder. Its path, relative to the folder and with `/`, is its ID. */
export interface Track {
  path: string
  title: string
  artist: string
  albumArtist?: string
  album: string
  track?: number
  disc?: number
  year?: number
  genre?: string
  seconds?: number
  size: number
  mtime: number
}

export interface MusicStatus {
  folder: string
  exists: boolean
  /** Whether the folder has been looked through before. */
  known: boolean
  scanning: boolean
  done: number
  total: number
  tracks: number
  /** Audio files in formats the app can't play. */
  unplayable: number
  error?: string
  covers: CoverSearch
}

/** How looking for albums' missing pictures is going, or went. */
export interface CoverSearch {
  looking: boolean
  done: number
  total: number
  found: number
  error?: string
}

export interface Playlist {
  id: string
  name: string
  /** Track paths. */
  tracks: string[]
}

/** What the user has made of their music; kept in one file in their library folder. */
export interface SavedMusic {
  v: 1
  favorites: string[]
  playlists: Playlist[]
}

/**
 * One hearing of a song. It carries the song's details, so what was heard is still known after the
 * file is moved, retagged or deleted.
 */
export interface Listen {
  id: string
  /** When it began, in UTC. */
  at: string
  /** Time it was really heard, without pauses. */
  seconds: number
  path: string
  title: string
  artist: string
  albumArtist?: string
  album: string
  genre?: string
  /** The whole song's length in seconds. */
  length?: number
}

/** An album or song on Bandcamp, as its page describes it. */
export interface BandcampRelease {
  /** `album/123` or `track/123`: what Bandcamp's own player is told to play. */
  id: string
  title: string
  artist: string
  url: string
  image?: string
  /** False when the artist lets it be played only on Bandcamp itself. */
  embeds?: false
}
