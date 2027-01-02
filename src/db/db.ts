import { Dexie, type EntityTable, type Table } from 'dexie'
import type { BookManifest } from '../books/types.ts'
import { hashId } from '../feeds/text.ts'

export type ReadingPosition = {
  bookId: string
  chapterIndex: number
  /** Index of the top-level block in the chapter, plus a character offset into it. */
  block: number
  offset: number
  /** 0..1 through the whole book, for progress bars. */
  percent: number
  updatedAt: number
}

/**
 * A book's bookmark, of which it has one. It's what says the book is being read, and how far it has
 * got; a ReadingPosition is only the page last looked at. Set by hand, or by reading for a while.
 */
export type Bookmark = ReadingPosition & { byHand?: boolean }

export type ShelfBook = {
  bookId: string
  title: string
  authors: string[]
  cover?: string
  addedAt: number
  finishedAt?: number
}

/** Substack follows from before the feed engine; v4 turns them into sources. */
type LegacyFollow = {
  id: string
  source: string
  target: string
  avatar?: string
  label: string
  url: string
  addedAt: number
}

/** A feed the reader follows. Lives only on this device. */
export type Source = {
  /** hashId(feedUrl) */
  id: string
  feedUrl: string
  siteUrl?: string
  title: string
  description?: string
  icon?: string
  tags: string[]
  addedAt: number
  lastFetchedAt?: number
  /** Sent back on the next fetch so an unchanged feed costs almost nothing. */
  etag?: string
  lastModified?: string
  lastError?: string
  /** Its articles are mostly episodes to listen to. */
  podcast?: boolean
}

/** One article from a source. Kept on the device, never sent anywhere. */
export type Article = {
  /** hashId(sourceId + guid) */
  id: string
  sourceId: string
  guid: string
  url?: string
  title?: string
  author?: string
  summary?: string
  /** As the feed carries it; sanitized when shown. */
  contentHtml?: string
  fullText: boolean
  image?: string
  /** An episode's recording. */
  audio?: { url: string; seconds?: number }
  /** Transcripts the show offers, in any of several kinds of file. */
  transcripts?: { url: string; type: string }[]
  categories: string[]
  publishedAt: number
  fetchedAt: number
  readAt?: number
}

export type FilterField = 'any' | 'title' | 'text' | 'author' | 'category'

/**
 * A rule that hides articles: those that don't contain `value` (op "contains") or that do
 * (op "not_contains"). Scoped to every source, one tag's sources, or one source.
 */
export type ContentFilter = {
  id: string
  field: FilterField
  op: 'contains' | 'not_contains'
  value: string
  caseSensitive: boolean
  scope: { kind: 'all' } | { kind: 'tag'; tag: string } | { kind: 'source'; sourceId: string }
  enabled: boolean
  createdAt: number
}

export type SettingsRow = { key: string; value: unknown }

/** A passage saved from the reader. Offsets are character offsets into top-level blocks. */
export type Quote = {
  id: string
  bookId: string
  bookTitle: string
  authors: string[]
  /** Project Gutenberg books only. */
  ebookNo?: number
  chapterIndex: number
  chapterTitle: string
  text: string
  note?: string
  start: { block: number; offset: number }
  end: { block: number; offset: number }
  createdAt: number
}

/** An imported EPUB's manifest. Its chapters, images and the original file are BookFiles. */
export type LocalBook = {
  id: string
  manifest: BookManifest
  addedAt: number
}

/** What the reader worked out about a file in `resources`, until the file changes. */
export type SavedCopy = LocalBook & { stamp: string }

/**
 * One file of an imported book: `ch-N.html` (text), `images/NAME`, the cover, and
 * `original.epub` so the book can be downloaded again or re-parsed by a better parser.
 */
export type BookFile = {
  bookId: string
  path: string
  text?: string
  blob?: Blob
}

/** How far into an episode or a recording the user has listened. */
export type Heard = {
  /** An article's ID, or a saved copy's. */
  id: string
  /** Which recording, when a text covers several. */
  track: number
  seconds: number
  /** Of that recording. */
  length: number
  done: boolean
  updatedAt: number
}

export const db = new Dexie('urdr') as Dexie & {
  positions: EntityTable<ReadingPosition, 'bookId'>
  bookmarks: EntityTable<Bookmark, 'bookId'>
  shelf: EntityTable<ShelfBook, 'bookId'>
  sources: EntityTable<Source, 'id'>
  articles: EntityTable<Article, 'id'>
  filters: EntityTable<ContentFilter, 'id'>
  settings: EntityTable<SettingsRow, 'key'>
  quotes: EntityTable<Quote, 'id'>
  localBooks: EntityTable<LocalBook, 'id'>
  bookFiles: Table<BookFile, [string, string]>
  savedCopies: EntityTable<SavedCopy, 'id'>
  heard: EntityTable<Heard, 'id'>
}

db.version(1).stores({
  positions: 'bookId, updatedAt',
  shelf: 'bookId, addedAt',
  follows: 'id, source, addedAt',
  settings: 'key',
})

db.version(2).stores({
  quotes: 'id, bookId, [bookId+chapterIndex], createdAt',
})

// Bluesky follows went away with the Reading Room.
db.version(3)
  .stores({})
  .upgrade((tx) => tx.table('follows').where('source').notEqual('substack').delete())

// The feed engine: follows become sources, and articles are stored on the device.
db.version(4)
  .stores({
    sources: 'id, &feedUrl, addedAt',
    articles: 'id, sourceId, publishedAt, [sourceId+publishedAt]',
    follows: null,
  })
  .upgrade(async (tx) => {
    const follows: LegacyFollow[] = await tx.table('follows').toArray()
    const sources: Source[] = follows
      .filter((f) => f.source === 'substack')
      .map((f) => {
        const feedUrl = new URL('/feed', f.target).href
        return {
          id: hashId(feedUrl),
          feedUrl,
          siteUrl: f.url,
          title: f.label,
          icon: f.avatar,
          tags: [],
          addedAt: f.addedAt,
        }
      })
    await tx.table('sources').bulkPut(sources)
  })

// Tags get an index so a tag view is one query; filter rules get a table.
db.version(5).stores({
  sources: 'id, &feedUrl, addedAt, *tags',
  filters: 'id, createdAt',
})

// Your own EPUBs, stored on the device.
db.version(6).stores({
  localBooks: 'id, addedAt',
  bookFiles: '[bookId+path], bookId',
})

// Copies of essays and talks, read where they are.
db.version(7).stores({ savedCopies: 'id' })

// Listening to podcasts and recordings. Feeds are read in full once more, for the episodes'
// recordings, which weren't kept before.
db.version(8)
  .stores({ heard: 'id, updatedAt' })
  .upgrade((tx) =>
    tx
      .table('sources')
      .toCollection()
      .modify((s: Source) => {
        delete s.etag
        delete s.lastModified
        delete s.lastFetchedAt
      }),
  )

// What's being read goes by bookmarks. The ones from before come from the library (readerBridge.ts).
db.version(9).stores({ bookmarks: 'bookId, updatedAt' })

/** The database's name before the app was renamed from Echtra to Urdr. */
export const LEGACY_DB_NAME = 'echtra'

/**
 * Dexie finds out by making the database and deleting it again. A page left in the middle of that
 * holds on to it, and the next one would wait for it without end, so the browser is asked instead.
 */
async function exists(name: string): Promise<boolean> {
  if (!('databases' in indexedDB)) return Dexie.exists(name)
  return (await indexedDB.databases()).some((d) => d.name === name)
}

/**
 * Copies a database left under the old name into this one, then deletes the old one, so
 * nothing is copied twice. Rows already here win over old ones with the same key.
 */
export async function migrateLegacyDatabase(target: Dexie, legacyName = LEGACY_DB_NAME) {
  if (!(await exists(legacyName))) return
  const legacy = new Dexie(legacyName)
  await legacy.open()
  const tables = await Promise.all(
    legacy.tables
      .filter((t) => target.tables.some((own) => own.name === t.name))
      .map(async (t) => ({ name: t.name, rows: await t.toArray() })),
  )
  legacy.close()
  await target.transaction('rw', target.tables, async () => {
    for (const { name, rows } of tables) {
      const table = target.table(name)
      // Every table here is keyed by one field of the row (bookId, id or key).
      const keyPath = table.schema.primKey.keyPath as string
      const existing = new Set((await table.toCollection().primaryKeys()).map(String))
      const missing = rows.filter((row) => !existing.has(String(row[keyPath])))
      if (missing.length) await table.bulkAdd(missing)
    }
  })
  await Dexie.delete(legacyName)
}

// Runs before any query, so the app never reads the new database half-filled. Sticky, so it
// also runs if the database is closed and opened again.
db.on(
  'ready',
  (vipDb) =>
    migrateLegacyDatabase(vipDb).catch((err) =>
      console.error('Copying the old Echtra database failed', err),
    ),
  true,
)
