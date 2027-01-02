import type { Database, SqlJsStatic, SqlValue } from 'sql.js'
import { copyFiltersOf, type CopyFilter } from './copies.ts'
import type { ExternalIds, Item, MediaType, Ownership, Person, Status } from '../model/types.ts'

/**
 * The local SQLite index (docs/PLAN.md, "Data model"). It is rebuilt from the files on every
 * launch and never synced, so it can change shape freely: no migrations, just a new schema.
 */
const SCHEMA = `
CREATE TABLE items (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  year INTEGER,
  cover_url TEXT,
  status TEXT NOT NULL,
  rating INTEGER,
  best INTEGER NOT NULL,
  notes TEXT,
  ownership TEXT,
  review TEXT,
  series TEXT,
  pages INTEGER,
  percent INTEGER,
  finished TEXT,
  progress_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE people (id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE);
CREATE TABLE person_categories (person_id TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE);
CREATE TABLE item_people (
  item_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  role TEXT NOT NULL,
  position INTEGER NOT NULL
);
-- "Sci-fi" and "sci-fi" are one tag, shown as first written.
CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
CREATE TABLE item_tags (item_id TEXT NOT NULL, tag_id INTEGER NOT NULL);
-- Options chosen in the user's own fields, on the item itself or on one of its quotes.
CREATE TABLE item_fields (
  item_id TEXT NOT NULL,
  field_id TEXT NOT NULL,
  value TEXT NOT NULL COLLATE NOCASE
);
-- What each book can be filtered by, for its copies (copies.ts).
CREATE TABLE item_copies (item_id TEXT NOT NULL, kind TEXT NOT NULL);
CREATE TABLE quotes (item_id TEXT NOT NULL, text TEXT NOT NULL, note TEXT);
-- One row per source ID. Not unique: two devices can save the same title before they sync,
-- and the index must still load.
CREATE TABLE external_ids (
  owner TEXT NOT NULL CHECK (owner IN ('item', 'person')),
  owner_id TEXT NOT NULL,
  source TEXT NOT NULL,
  value TEXT NOT NULL
);
CREATE INDEX external_ids_lookup ON external_ids (owner, source, value);
CREATE INDEX person_categories_person ON person_categories (person_id);
CREATE INDEX item_people_item ON item_people (item_id);
CREATE INDEX item_tags_item ON item_tags (item_id);
CREATE INDEX item_fields_item ON item_fields (item_id, field_id);
CREATE INDEX item_copies_item ON item_copies (item_id);
CREATE INDEX quotes_item ON quotes (item_id);
`

/** One row of the library list. */
export interface ItemRow {
  id: string
  type: MediaType
  title: string
  year?: number
  coverUrl?: string
  status: Status
  ownership?: Ownership
  rating?: number
  /** Flagged as one of the best. */
  best?: true
  /** Credited names in order, such as the authors. */
  people: string[]
  tags: string[]
  /** 0 to 100, for something begun. */
  percent?: number
  /** The last day it was finished. */
  finished?: string
  /** Its ID in the reader, if it can be read there. */
  readerId?: string
}

export const SORTS = [
  'added',
  'title',
  'author',
  'recent',
  'finished',
  'rating',
  'year',
  'pages',
] as const
export type Sort = (typeof SORTS)[number]

const BY_TITLE = 'i.title COLLATE NOCASE, i.id'

/** What each sort goes by, whether the highest comes first, and what settles a tie. */
const ORDER: Record<Sort, { by: string; down: boolean; tie: string }> = {
  added: { by: 'i.created_at', down: true, tie: 'i.id' },
  title: { by: 'i.title COLLATE NOCASE', down: false, tie: 'i.year, i.id' },
  author: {
    by: `(SELECT p.name FROM item_people ip JOIN people p ON p.id = ip.person_id
      WHERE ip.item_id = i.id ORDER BY ip.position LIMIT 1) COLLATE NOCASE`,
    down: false,
    tie: BY_TITLE,
  },
  // By their bookmarks; the rest follow by when they were changed.
  recent: { by: 'i.progress_at', down: true, tie: 'i.updated_at DESC, i.id' },
  finished: { by: 'i.finished', down: true, tie: BY_TITLE },
  pages: { by: 'i.pages', down: true, tie: BY_TITLE },
  year: { by: 'i.year', down: true, tie: BY_TITLE },
  rating: { by: 'i.rating', down: true, tie: BY_TITLE },
}

/** Items with nothing to go by are last, whichever way round the rest are. */
function orderBy(sort: Sort, reverse = false): string {
  const { by, down, tie } = ORDER[sort]
  return `${by} ${down !== reverse ? 'DESC' : 'ASC'} NULLS LAST, ${tie}`
}

export interface ItemFilter {
  type?: MediaType
  status?: Status
  /** Exact tag name, ignoring case. */
  tag?: string
  ownership?: Ownership
  /** Has a copy of this kind, or is without one. */
  copy?: CopyFilter
  /** Flagged as one of the best. */
  best?: boolean
  /** Can be read in the reader. */
  readable?: boolean
  /** Credits this person, in any role. */
  personId?: string
  /** Credits someone in this category, ignoring case. */
  personCategory?: string
  /** Field ID to an option the item, or a quote from it, must carry; ANY_OPTION for any. */
  fields?: Record<string, string>
  /** Words to find in the title, a credited name, the notes or a quote. */
  text?: string
  sort?: Sort
  /** The other way round from how the sort usually goes. */
  reverse?: boolean
}

/** Matches items with any option chosen in a field. */
export const ANY_OPTION = '*'

export interface TagCount {
  name: string
  count: number
}

/** Joins names inside one SQL value; no name contains this control character. */
const SEP = '\u001f'

export class SqlIndex {
  private readonly db: Database

  private constructor(db: Database) {
    this.db = db
  }

  static create(SQL: SqlJsStatic): SqlIndex {
    const db = new SQL.Database()
    db.exec(SCHEMA)
    return new SqlIndex(db)
  }

  private run(sql: string, params: SqlValue[] = []) {
    this.db.run(sql, params)
  }

  private rows<T>(sql: string, params: SqlValue[] = []): T[] {
    const stmt = this.db.prepare(sql)
    try {
      stmt.bind(params)
      const out: T[] = []
      while (stmt.step()) out.push(stmt.getAsObject() as T)
      return out
    } finally {
      stmt.free()
    }
  }

  private transaction(fn: () => void) {
    this.db.exec('BEGIN')
    try {
      fn()
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  private putExternalIds(owner: 'item' | 'person', id: string, ids: ExternalIds) {
    this.run('DELETE FROM external_ids WHERE owner = ? AND owner_id = ?', [owner, id])
    for (const [source, value] of Object.entries(ids))
      if (value)
        this.run('INSERT INTO external_ids VALUES (?, ?, ?, ?)', [owner, id, source, value])
  }

  putPerson(p: Person) {
    this.transaction(() => {
      this.run('INSERT OR REPLACE INTO people VALUES (?, ?)', [p.id, p.name])
      this.run('DELETE FROM person_categories WHERE person_id = ?', [p.id])
      for (const name of p.categories ?? [])
        this.run('INSERT INTO person_categories VALUES (?, ?)', [p.id, name])
      this.putExternalIds('person', p.id, p.externalIds)
    })
  }

  putItem(item: Item) {
    this.transaction(() => {
      this.run(
        'INSERT OR REPLACE INTO items VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          item.id,
          item.type,
          item.title,
          item.year ?? null,
          item.coverUrl ?? null,
          item.status,
          item.rating ?? null,
          item.best ? 1 : 0,
          item.notes ?? null,
          item.ownership ?? null,
          item.review ?? null,
          item.series?.name ?? null,
          item.pages ?? null,
          item.status === 'in-progress' || item.status === 'stopped'
            ? (item.progress?.percent ?? null)
            : null,
          (item.reads ?? [])
            .flatMap((r) => r.finished ?? [])
            .toSorted()
            .at(-1) ?? null,
          item.progress?.updatedAt ?? null,
          item.createdAt,
          item.updatedAt,
        ],
      )
      this.run('DELETE FROM item_people WHERE item_id = ?', [item.id])
      item.credits.forEach((c, i) =>
        this.run('INSERT INTO item_people VALUES (?, ?, ?, ?)', [item.id, c.personId, c.role, i]),
      )
      this.run('DELETE FROM item_tags WHERE item_id = ?', [item.id])
      for (const name of new Set(item.tags)) {
        this.run('INSERT OR IGNORE INTO tags (name) VALUES (?)', [name])
        this.run('INSERT INTO item_tags SELECT ?, id FROM tags WHERE name = ?', [item.id, name])
      }
      this.run('DELETE FROM item_fields WHERE item_id = ?', [item.id])
      for (const fields of [item.fields, ...(item.quotes ?? []).map((q) => q.fields)])
        for (const [fieldId, values] of Object.entries(fields ?? {}))
          for (const value of values)
            this.run('INSERT INTO item_fields VALUES (?, ?, ?)', [item.id, fieldId, value])
      this.run('DELETE FROM item_copies WHERE item_id = ?', [item.id])
      for (const kind of copyFiltersOf(item))
        this.run('INSERT INTO item_copies VALUES (?, ?)', [item.id, kind])
      this.run('DELETE FROM quotes WHERE item_id = ?', [item.id])
      for (const q of item.quotes ?? [])
        this.run('INSERT INTO quotes VALUES (?, ?, ?)', [item.id, q.text, q.note ?? null])
      this.putExternalIds('item', item.id, item.externalIds)
    })
  }

  /** Shows a tag as spelled here: the table keeps the first spelling it met. */
  respellTag(name: string) {
    this.run('UPDATE tags SET name = ? WHERE name = ?', [name, name])
  }

  /** The first item or person with this source ID, if any. */
  findByExternalId(
    owner: 'item' | 'person',
    source: keyof ExternalIds,
    value: string,
  ): string | undefined {
    return this.rows<{ owner_id: string }>(
      'SELECT owner_id FROM external_ids WHERE owner = ? AND source = ? AND value = ? LIMIT 1',
      [owner, source, value],
    )[0]?.owner_id
  }

  /** The first person with this name, ignoring case. */
  findPersonByName(name: string): string | undefined {
    return this.rows<{ id: string }>('SELECT id FROM people WHERE name = ? ORDER BY id LIMIT 1', [
      name,
    ])[0]?.id
  }

  removeItem(id: string) {
    this.transaction(() => {
      this.run('DELETE FROM items WHERE id = ?', [id])
      this.run('DELETE FROM item_people WHERE item_id = ?', [id])
      this.run('DELETE FROM item_tags WHERE item_id = ?', [id])
      this.run('DELETE FROM item_fields WHERE item_id = ?', [id])
      this.run('DELETE FROM item_copies WHERE item_id = ?', [id])
      this.run('DELETE FROM quotes WHERE item_id = ?', [id])
      this.run("DELETE FROM external_ids WHERE owner = 'item' AND owner_id = ?", [id])
    })
  }

  removePerson(id: string) {
    this.transaction(() => {
      this.run('DELETE FROM people WHERE id = ?', [id])
      this.run('DELETE FROM person_categories WHERE person_id = ?', [id])
      this.run("DELETE FROM external_ids WHERE owner = 'person' AND owner_id = ?", [id])
    })
  }

  /** Tags on at least one item, A to Z, with how many items carry each. */
  listTags(): TagCount[] {
    return this.rows<TagCount>(
      `SELECT t.name, count(*) AS count FROM tags t JOIN item_tags it ON it.tag_id = t.id
       GROUP BY t.id ORDER BY t.name`,
    )
  }

  /** Saved items matching the filter; all of them, newest first, by default. */
  listItems(filter: ItemFilter = {}): ItemRow[] {
    interface Row {
      id: string
      type: MediaType
      title: string
      year: number | null
      cover_url: string | null
      status: Status
      ownership: Ownership | null
      best: number
      rating: number | null
      people: string | null
      tags: string | null
      percent: number | null
      finished: string | null
      reader_id: string | null
    }
    const where: string[] = []
    const params: SqlValue[] = [SEP, SEP]
    if (filter.type) {
      where.push('i.type = ?')
      params.push(filter.type)
    }
    if (filter.status) {
      where.push('i.status = ?')
      params.push(filter.status)
    }
    if (filter.tag) {
      where.push(
        'EXISTS (SELECT 1 FROM item_tags it JOIN tags t ON t.id = it.tag_id WHERE it.item_id = i.id AND t.name = ?)',
      )
      params.push(filter.tag)
    }
    if (filter.best) where.push('i.best = 1')
    if (filter.ownership) {
      where.push('i.ownership = ?')
      params.push(filter.ownership)
    }
    if (filter.copy) {
      where.push('EXISTS (SELECT 1 FROM item_copies c WHERE c.item_id = i.id AND c.kind = ?)')
      params.push(filter.copy)
    }
    if (filter.readable)
      where.push(
        "EXISTS (SELECT 1 FROM external_ids e WHERE e.owner = 'item' AND e.owner_id = i.id AND e.source = 'urdr')",
      )
    if (filter.personId) {
      where.push(
        'EXISTS (SELECT 1 FROM item_people ip WHERE ip.item_id = i.id AND ip.person_id = ?)',
      )
      params.push(filter.personId)
    }
    if (filter.personCategory) {
      where.push(
        'EXISTS (SELECT 1 FROM item_people ip JOIN person_categories pc ON pc.person_id = ip.person_id WHERE ip.item_id = i.id AND pc.name = ?)',
      )
      params.push(filter.personCategory)
    }
    for (const [fieldId, value] of Object.entries(filter.fields ?? {})) {
      const any = value === ANY_OPTION
      where.push(
        `EXISTS (SELECT 1 FROM item_fields f WHERE f.item_id = i.id AND f.field_id = ?${any ? '' : ' AND f.value = ?'})`,
      )
      params.push(fieldId, ...(any ? [] : [value]))
    }
    const text = filter.text?.trim()
    if (text) {
      // Matches the title, series, a credited name, the notes, the review or a quote. "!" escapes, so % and _ are literal.
      const like = `%${text.replace(/[!%_]/g, '!$&')}%`
      where.push(`(i.title LIKE ? ESCAPE '!' OR i.notes LIKE ? ESCAPE '!' OR i.review LIKE ? ESCAPE '!'
        OR i.series LIKE ? ESCAPE '!' OR EXISTS (
        SELECT 1 FROM item_people ip JOIN people p ON p.id = ip.person_id
        WHERE ip.item_id = i.id AND p.name LIKE ? ESCAPE '!')
        OR EXISTS (SELECT 1 FROM quotes q WHERE q.item_id = i.id
          AND (q.text LIKE ? ESCAPE '!' OR q.note LIKE ? ESCAPE '!')))`)
      params.push(like, like, like, like, like, like, like)
    }
    const rows = this.rows<Row>(
      `SELECT i.id, i.type, i.title, i.year, i.cover_url, i.status, i.ownership, i.rating, i.best,
        i.percent, i.finished,
        (SELECT value FROM external_ids e WHERE e.owner = 'item' AND e.owner_id = i.id
          AND e.source = 'urdr') AS reader_id,
        (SELECT group_concat(name, ?) FROM
          (SELECT p.name FROM item_people ip JOIN people p ON p.id = ip.person_id
           WHERE ip.item_id = i.id ORDER BY ip.position)) AS people,
        (SELECT group_concat(name, ?) FROM
          (SELECT t.name FROM item_tags it JOIN tags t ON t.id = it.tag_id
           WHERE it.item_id = i.id ORDER BY t.name)) AS tags
      FROM items i
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY ${orderBy(filter.sort ?? 'added', filter.reverse)}`,
      params,
    )
    const list = (s: string | null) => (s ? s.split(SEP) : [])
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      year: r.year ?? undefined,
      coverUrl: r.cover_url ?? undefined,
      status: r.status,
      ownership: r.ownership ?? undefined,
      rating: r.rating ?? undefined,
      best: r.best === 1 || undefined,
      people: list(r.people),
      tags: list(r.tags),
      percent: r.percent ?? undefined,
      finished: r.finished ?? undefined,
      readerId: r.reader_id ?? undefined,
    }))
  }

  close() {
    this.db.close()
  }
}
