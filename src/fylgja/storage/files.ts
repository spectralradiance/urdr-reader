import {
  ARTICLE_STAGES,
  FLAGGED_GROUP,
  MEDIA_TYPES,
  OWNERSHIPS,
  ROLES,
  STATUSES,
  type ArticleGoal,
  type ArticleSource,
  type ExternalIds,
  type FieldDef,
  type FieldValues,
  type Goal,
  type Item,
  type ListEntry,
  type ListSection,
  type Person,
  type Place,
  type Progress,
  type Quote,
  type Reading,
  type ReadDates,
  type ReadingList,
  type RefreshableField,
  type Series,
} from '../model/types.ts'

/** Where each record lives in the library folder (and, from Phase 4, the Git repo). */
export const ITEMS_DIR = 'items'
export const PEOPLE_DIR = 'people'
export const FIELDS_DIR = 'fields'
export const GOALS_DIR = 'goals'
export const ARTICLES_DIR = 'articles'
export const READINGS_DIR = 'readings'
export const LISTS_DIR = 'lists'
export const itemPath = (id: string) => `${ITEMS_DIR}/${id}.json`
export const personPath = (id: string) => `${PEOPLE_DIR}/${id}.json`
export const fieldPath = (id: string) => `${FIELDS_DIR}/${id}.json`
export const goalPath = (id: string) => `${GOALS_DIR}/${id}.json`
export const articlePath = (id: string) => `${ARTICLES_DIR}/${id}.json`
export const readingPath = (id: string) => `${READINGS_DIR}/${id}.json`
export const listPath = (id: string) => `${LISTS_DIR}/${id}.json`

/**
 * Two-space JSON with a final newline, one field per line, so Git diffs and merges stay
 * readable and edits to different fields of one item rarely collide.
 */
export function toFileText(
  record: Item | Person | FieldDef | Goal | ArticleGoal | Reading | ReadingList,
): string {
  return `${JSON.stringify(record, null, 2)}\n`
}

export class FileFormatError extends Error {}

function fail(message: string): never {
  throw new FileFormatError(message)
}

type Obj = Record<string, unknown>

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

function str(o: Obj, key: string): string {
  const v = o[key]
  return typeof v === 'string' && v !== '' ? v : fail(`"${key}" must be a non-empty string`)
}

function optStr(o: Obj, key: string): string | undefined {
  const v = o[key]
  if (v === undefined) return undefined
  return typeof v === 'string' ? v : fail(`"${key}" must be a string`)
}

function optNum(o: Obj, key: string): number | undefined {
  const v = o[key]
  if (v === undefined) return undefined
  return typeof v === 'number' && Number.isFinite(v) ? v : fail(`"${key}" must be a number`)
}

function oneOf<T extends string>(o: Obj, key: string, values: readonly T[]): T {
  const v = o[key]
  return values.includes(v as T) ? (v as T) : fail(`"${key}" must be one of ${values.join(', ')}`)
}

function strings(o: Obj, key: string): string[] {
  const v = o[key]
  if (v === undefined) return []
  if (!Array.isArray(v) || v.some((s) => typeof s !== 'string'))
    fail(`"${key}" must be a list of strings`)
  return v as string[]
}

function externalIds(v: unknown): ExternalIds {
  if (v === undefined) return {}
  if (!isObject(v)) fail('"externalIds" must be an object')
  const out: ExternalIds = {}
  for (const key of [
    'openLibrary',
    'musicBrainz',
    'tmdb',
    'isbn',
    'goodreads',
    'bandcamp',
    'urdr',
  ] as const) {
    const id = optStr(v, key)
    if (id) out[key] = id
  }
  return out
}

function object(text: string): Obj {
  const o: unknown = JSON.parse(text)
  if (!isObject(o)) fail('not a JSON object')
  if (o.v !== 1) fail(`unknown format version ${JSON.stringify(o.v)}; update the app to read it`)
  return o
}

/** Chosen options by field; empty lists are dropped, and undefined means none at all. */
function fieldValues(o: Obj): FieldValues | undefined {
  const v = o.fields
  if (v === undefined) return undefined
  if (!isObject(v)) fail('"fields" must be an object')
  const out: FieldValues = {}
  for (const key of Object.keys(v)) {
    const values = strings(v, key)
    if (values.length) out[key] = values
  }
  return Object.keys(out).length ? out : undefined
}

function num(o: Obj, key: string): number {
  return optNum(o, key) ?? fail(`"${key}" must be a number`)
}

function child(o: Obj, key: string): Obj | undefined {
  const v = o[key]
  if (v === undefined) return undefined
  return isObject(v) ? v : fail(`"${key}" must be an object`)
}

const spot = (o: Obj) => ({ block: num(o, 'block'), offset: num(o, 'offset') })

function passage(q: Obj): Quote['passage'] {
  const p = child(q, 'passage')
  if (!p) return undefined
  return {
    bookId: str(p, 'bookId'),
    chapterIndex: num(p, 'chapterIndex'),
    start: spot(child(p, 'start') ?? {}),
    end: spot(child(p, 'end') ?? {}),
  }
}

function day(o: Obj, key: string): string | undefined {
  const v = optStr(o, key)
  if (v !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail(`"${key}" must be a date`)
  return v
}

function reads(o: Obj): ReadDates[] | undefined {
  const v = o.reads
  if (v === undefined) return undefined
  if (!Array.isArray(v)) fail('"reads" must be a list')
  const out = (v as unknown[]).map((r): ReadDates => {
    if (!isObject(r)) fail('each read must be an object')
    return { id: str(r, 'id'), started: day(r, 'started'), finished: day(r, 'finished') }
  })
  return out.length ? out : undefined
}

function progress(o: Obj): Progress | undefined {
  const p = child(o, 'progress')
  if (!p) return undefined
  const at = child(p, 'place')
  const place: Place | undefined = at && { chapterIndex: num(at, 'chapterIndex'), ...spot(at) }
  return {
    percent: num(p, 'percent'),
    page: optNum(p, 'page'),
    place,
    updatedAt: str(p, 'updatedAt'),
  }
}

function series(o: Obj): Series | undefined {
  const s = child(o, 'series')
  return s && { name: str(s, 'name'), number: optStr(s, 'number') }
}

function quoteSource(q: Obj): Quote['source'] {
  const s = child(q, 'source')
  return s && { name: str(s, 'name'), url: str(s, 'url') }
}

function quotes(o: Obj): Quote[] | undefined {
  const v = o.quotes
  if (v === undefined) return undefined
  if (!Array.isArray(v)) fail('"quotes" must be a list')
  const out = (v as unknown[]).map((q): Quote => {
    if (!isObject(q)) fail('each quote must be an object')
    return {
      id: str(q, 'id'),
      text: str(q, 'text'),
      location: optStr(q, 'location'),
      note: optStr(q, 'note'),
      fields: fieldValues(q),
      source: quoteSource(q),
      passage: passage(q),
      createdAt: str(q, 'createdAt'),
      updatedAt: str(q, 'updatedAt'),
    }
  })
  return out.length ? out : undefined
}

const REFRESHABLE: readonly RefreshableField[] = ['title', 'year', 'coverUrl', 'credits']

/** Reads an item file, checking each field, so a hand-edited or newer file fails clearly. */
/**
 * Albums and musicians used to be marked with this word; now they're liked, which is the same heart
 * books have. Files are only rewritten once they're next changed.
 */
const isOldLike = (mark: string) => mark.toLowerCase() === 'inspiration'

export function parseItem(text: string): Item {
  const o = object(text)
  const rating = optNum(o, 'rating')
  if (rating !== undefined && !(rating >= 1 && rating <= 5)) fail('"rating" must be 1 to 5')
  if (o.credits !== undefined && !Array.isArray(o.credits)) fail('"credits" must be a list')
  const credits = ((o.credits as unknown[] | undefined) ?? []).map((c) => {
    if (!isObject(c)) fail('each credit must be an object')
    return { personId: str(c, 'personId'), role: oneOf(c, 'role', ROLES) }
  })
  const editedFields = strings(o, 'editedFields')
  if (editedFields.some((f) => !REFRESHABLE.includes(f as RefreshableField)))
    fail(`"editedFields" may only list ${REFRESHABLE.join(', ')}`)
  const type = oneOf(o, 'type', MEDIA_TYPES)
  const tags = strings(o, 'tags')
  const oldLike = type === 'album' && tags.some(isOldLike)
  return {
    v: 1,
    id: str(o, 'id'),
    type,
    title: str(o, 'title'),
    year: optNum(o, 'year'),
    coverUrl: optStr(o, 'coverUrl'),
    status: oneOf(o, 'status', STATUSES),
    rating,
    best: o.best === true || oldLike || undefined,
    notes: optStr(o, 'notes'),
    review: optStr(o, 'review'),
    pages: optNum(o, 'pages'),
    series: series(o),
    reads: reads(o),
    progress: progress(o),
    ownership: o.ownership === undefined ? undefined : oneOf(o, 'ownership', OWNERSHIPS),
    link: optStr(o, 'link'),
    fields: fieldValues(o),
    quotes: quotes(o),
    externalIds: externalIds(o.externalIds),
    credits,
    tags: oldLike ? tags.filter((t) => !isOldLike(t)) : tags,
    editedFields: editedFields as RefreshableField[],
    createdAt: str(o, 'createdAt'),
    updatedAt: str(o, 'updatedAt'),
  }
}

/** Texts by name; undefined when there are none. */
function texts(o: Obj, key: string): Record<string, string> | undefined {
  const v = o[key] ?? {}
  if (!isObject(v)) fail(`"${key}" must be an object`)
  const all = Object.entries(v).map(([k, t]): [string, string] =>
    typeof t === 'string' ? [k, t] : fail(`"${key}" must hold text`),
  )
  return all.length ? Object.fromEntries(all) : undefined
}

export function parseField(text: string): FieldDef {
  const o = object(text)
  return {
    v: 1,
    id: str(o, 'id'),
    // What favorites were called when the mark was a flag; a name of the user's own stays.
    name: o.id === FLAGGED_GROUP && str(o, 'name') === 'Flagged' ? 'Favorites' : str(o, 'name'),
    options: strings(o, 'options'),
    descriptions: texts(o, 'descriptions'),
    showInList: o.showInList !== false,
    createdAt: str(o, 'createdAt'),
    updatedAt: str(o, 'updatedAt'),
  }
}

export function parseGoal(text: string): Goal {
  const o = object(text)
  return { v: 1, id: str(o, 'id'), books: num(o, 'books'), updatedAt: str(o, 'updatedAt') }
}

function articleSource(v: unknown): ArticleSource {
  if (!isObject(v)) fail('"sources" must be a list of objects')
  return {
    id: str(v, 'id'),
    title: str(v, 'title'),
    by: optStr(v, 'by'),
    link: optStr(v, 'link'),
    file: optStr(v, 'file'),
    itemId: optStr(v, 'itemId'),
    used: v.used === true || undefined,
  }
}

export function parseArticle(text: string): ArticleGoal {
  const o = object(text)
  const sources = o.sources ?? []
  if (!Array.isArray(sources)) fail('"sources" must be a list')
  return {
    v: 1,
    id: str(o, 'id'),
    title: str(o, 'title'),
    about: optStr(o, 'about'),
    stage: oneOf(o, 'stage', ARTICLE_STAGES),
    sources: sources.map(articleSource),
    createdAt: str(o, 'createdAt'),
    updatedAt: str(o, 'updatedAt'),
  }
}

function listSection(v: unknown): ListSection {
  if (!isObject(v)) fail('"sections" must be a list of objects')
  const topic = child(v, 'topic')
  return {
    id: str(v, 'id'),
    name: str(v, 'name'),
    about: optStr(v, 'about'),
    topic: topic && { group: str(topic, 'group'), name: str(topic, 'name') },
  }
}

function listEntry(v: unknown): ListEntry {
  if (!isObject(v)) fail('"entries" must be a list of objects')
  return {
    id: str(v, 'id'),
    section: optStr(v, 'section'),
    title: str(v, 'title'),
    by: optStr(v, 'by'),
    itemId: optStr(v, 'itemId'),
    readingId: optStr(v, 'readingId'),
    note: optStr(v, 'note'),
    done: v.done === true || undefined,
  }
}

export function parseList(text: string): ReadingList {
  const o = object(text)
  const { sections = [], entries = [] } = o
  if (!Array.isArray(sections)) fail('"sections" must be a list')
  if (!Array.isArray(entries)) fail('"entries" must be a list')
  return {
    v: 1,
    id: str(o, 'id'),
    title: str(o, 'title'),
    about: optStr(o, 'about'),
    stage: o.stage === undefined ? undefined : oneOf(o, 'stage', ARTICLE_STAGES),
    sections: sections.map(listSection),
    entries: entries.map(listEntry),
    createdAt: str(o, 'createdAt'),
    updatedAt: str(o, 'updatedAt'),
  }
}

export function parseReading(text: string): Reading {
  const o = object(text)
  return {
    v: 1,
    id: str(o, 'id'),
    title: str(o, 'title'),
    by: optStr(o, 'by'),
    kind: optStr(o, 'kind'),
    link: optStr(o, 'link'),
    file: optStr(o, 'file'),
    about: optStr(o, 'about'),
    fields: fieldValues(o),
    createdAt: str(o, 'createdAt'),
    updatedAt: str(o, 'updatedAt'),
  }
}

export function parsePerson(text: string): Person {
  const o = object(text)
  const all = strings(o, 'categories')
  const categories = all.filter((c) => !isOldLike(c))
  const genres = strings(o, 'genres')
  return {
    v: 1,
    id: str(o, 'id'),
    name: str(o, 'name'),
    categories: categories.length ? categories : undefined,
    genres: genres.length ? genres : undefined,
    best: o.best === true || categories.length < all.length || undefined,
    quotes: quotes(o),
    externalIds: externalIds(o.externalIds),
  }
}
