import type { CopyFilter } from '../library/copies.ts'
import type { MediaType, Ownership, Role, Status } from '../model/types.ts'

/** Status names depend on the media: you read a book but listen to an album. */
export const STATUS_LABEL: Record<MediaType, Record<Status, string>> = {
  book: {
    none: 'No status',
    todo: 'To read',
    'in-progress': 'Reading',
    done: 'Read',
    stopped: 'Did not finish',
  },
  album: {
    none: 'No status',
    todo: 'To listen',
    'in-progress': 'Listening',
    done: 'Listened',
    stopped: 'Did not finish',
  },
  movie: {
    none: 'No status',
    todo: 'To watch',
    'in-progress': 'Watching',
    done: 'Watched',
    stopped: 'Did not finish',
  },
}

/** For filters that span every media type. */
export const STATUS_LABEL_ANY: Record<Status, string> = {
  none: 'No status',
  todo: 'To do',
  'in-progress': 'In progress',
  done: 'Done',
  stopped: 'Did not finish',
}

export const OWNERSHIP_LABEL: Record<Ownership, string> = {
  owned: 'Owned',
  borrowed: 'Borrowed',
  sample: 'Sample',
  wishlist: 'Wishlist',
  'not-owned': 'Not owned',
}

export const COPY_LABEL: Record<CopyFilter, string> = {
  have: 'Have a copy',
  physical: 'Physical',
  digital: 'Digital',
  'google-play': 'Google Play',
  kobo: 'Kobo',
  local: 'Local file',
  drive: 'Drive',
  'need-local': 'Need a local file',
  'paper-only': 'Only on paper',
  elsewhere: 'Digital, kept elsewhere',
  none: 'No copy at all',
}

export const TYPE_LABEL: Record<MediaType, string> = {
  book: 'Book',
  album: 'Album',
  movie: 'Film',
}

export const ROLE_LABEL: Record<Role, string> = {
  author: 'Author',
  editor: 'Editor',
  translator: 'Translator',
  contributor: 'Contributor',
  artist: 'Artist',
  director: 'Director',
  producer: 'Producer',
}

export const CREATORS_LABEL: Record<MediaType, string> = {
  book: 'Authors',
  album: 'Artists',
  movie: 'Directors',
}
