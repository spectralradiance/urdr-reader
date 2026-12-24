import type { MediaType } from '../model/types.ts'
import { musicBrainz } from './musicBrainz.ts'
import { openLibrary } from './openLibrary.ts'
import type { Provider } from './provider.ts'
import { tmdb } from './tmdb.ts'

/** The source searched for each media type. */
export const PROVIDERS: Record<MediaType, Provider> = {
  book: openLibrary,
  album: musicBrainz,
  movie: tmdb,
}

export const MEDIA_LABELS: Record<MediaType, { plural: string; placeholder: string }> = {
  book: { plural: 'Books', placeholder: 'Search books by title or author' },
  album: { plural: 'Music', placeholder: 'Search albums by title or artist' },
  movie: { plural: 'Films', placeholder: 'Search films by title' },
}
