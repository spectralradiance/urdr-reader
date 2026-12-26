/**
 * The library's data model (docs/PLAN.md, "Data model"). In the user's Git repo each item and
 * person is one JSON file, `items/<id>.json` and `people/<id>.json`, and so is each field the
 * user makes, `fields/<id>.json`, and each yearly reading goal, `goals/<year>.json`; the local SQLite index
 * mirrors this shape and is rebuilt from those files, never synced.
 */

export const MEDIA_TYPES = ['book', 'album', 'movie'] as const
export type MediaType = (typeof MEDIA_TYPES)[number]

/** `none` is for items whose status isn't known, such as a shelf imported from a list. */
export const STATUSES = ['none', 'todo', 'in-progress', 'done', 'stopped'] as const
export type Status = (typeof STATUSES)[number]

/** Whether the user has the item. Left out of the file when they haven't said. */
export const OWNERSHIPS = ['owned', 'borrowed', 'sample', 'wishlist', 'not-owned'] as const
export type Ownership = (typeof OWNERSHIPS)[number]

/** IDs in public sources. They drive deduplication, metadata refresh and recommendations. */
export interface ExternalIds {
  openLibrary?: string
  musicBrainz?: string
  tmdb?: string
  isbn?: string
  goodreads?: string
  /** `album/123` or `track/123`, as Bandcamp's player knows it. */
  bandcamp?: string
  /** The book in Urdr's reader: `pg2199` for a hosted one, `epub-…` for one of the user's files. */
  urdr?: string
}

/** One time through a book. Dates are local days, `YYYY-MM-DD`, and either can be unknown. */
export interface ReadDates {
  id: string
  started?: string
  finished?: string
}

/** A spot in the reader, as `ReadingPosition` keeps it. */
export interface Place {
  chapterIndex: number
  block: number
  offset: number
}

export interface Progress {
  /** 0 to 100. */
  percent: number
  /** The page the user typed, for a book read elsewhere. */
  page?: number
  /** Where the reader was, so another device can carry on from there. */
  place?: Place
  updatedAt: string
}

export interface Series {
  name: string
  /** As written, since series have a "2.5" and a "1-3". */
  number?: string
}

/** How many books the user means to read in a year. The ID is the year. */
export interface Goal {
  v: 1
  id: string
  books: number
  updatedAt: string
}

export const ROLES = [
  'author',
  'editor',
  'translator',
  'contributor',
  'director',
  'artist',
  'producer',
] as const
export type Role = (typeof ROLES)[number]

export interface Credit {
  personId: string
  role: Role
}

/** Fields a source can fill in, and so the fields a refresh may overwrite. */
export type RefreshableField = 'title' | 'year' | 'coverUrl' | 'credits'

/**
 * Values chosen in the user's own multiselect fields: field ID to option names. Names are
 * stored rather than IDs, as with tags, so a file reads on its own.
 */
export type FieldValues = Record<string, string[]>

/** A passage from an item, or something a person said. */
export interface Quote {
  id: string
  text: string
  /** Where it is, in the user's words: "p. 42", "ch. 3". */
  location?: string
  /** The user's comment on it. */
  note?: string
  fields?: FieldValues
  /** Where the words were found, for one that came from a public source. */
  source?: { name: string; url: string }
  /** Where it is in the reader, for one saved there or matched to its line. */
  passage?: {
    bookId: string
    chapterIndex: number
    start: { block: number; offset: number }
    end: { block: number; offset: number }
  }
  createdAt: string
  updatedAt: string
}

/** What a quote is kept with. */
export interface QuoteOwner {
  kind: 'item' | 'person'
  id: string
}

export interface Item {
  /** Format version of this file, so older and newer app versions can read each other. */
  v: 1
  id: string
  type: MediaType
  title: string
  year?: number
  /** Shown from the source's own service; never stored or exported as an image file. */
  coverUrl?: string
  status: Status
  /** 1 to 5. */
  rating?: number
  /** Flagged as one of the best. Left out when not. */
  best?: true
  notes?: string
  /** What the user thought of it, written to be shared; `notes` are for themselves. */
  review?: string
  pages?: number
  series?: Series
  /** Oldest first. Left out when empty. */
  reads?: ReadDates[]
  progress?: Progress
  ownership?: Ownership
  /** Any web address the user wants to keep with the item. */
  link?: string
  /** Left out when empty, as is `quotes`. */
  fields?: FieldValues
  quotes?: Quote[]
  externalIds: ExternalIds
  credits: Credit[]
  /** Tag names, stored inline so one file holds the whole item and merges cleanly in Git. */
  tags: string[]
  /** Fields the user changed by hand. A refresh from the source never overwrites these. */
  editedFields: RefreshableField[]
  createdAt: string
  updatedAt: string
}

/**
 * The one group with a fixed ID: categories for flagged books. A book in any of them is flagged,
 * and a flagged book may be in none. Libraries without the group just have the flag.
 */
export const FLAGGED_GROUP = 'f1a99ed0-0000-4000-8000-000000000001'

/** A multiselect field the user made, one file each: `fields/<id>.json`. */
export interface FieldDef {
  v: 1
  id: string
  name: string
  /** In the order they're offered. */
  options: string[]
  /** Show an item's values in the library list. */
  showInList: boolean
  createdAt: string
  updatedAt: string
}

export interface Person {
  v: 1
  id: string
  name: string
  /** The user's own groupings, such as "Poet" or "Stoic"; left out when empty. */
  categories?: string[]
  /** What a musician plays, the main genre first; left out where the files' own tags decide. */
  genres?: string[]
  /** Flagged as one of the best. Left out when not. */
  best?: true
  /** Quotes kept with the person rather than with any one book. Left out when empty. */
  quotes?: Quote[]
  externalIds: ExternalIds
}
