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

/** An album or song on Bandcamp, as its page describes it. */
export interface BandcampRelease {
  /** `album/123` or `track/123`: what Bandcamp's own player is told to play. */
  id: string
  title: string
  artist: string
  url: string
  image?: string
}
