import { DAY, createFetcher, defaultCache, type GetJson } from './http.ts'
import type { Provider, ResultDetails, SearchResult } from './provider.ts'

/**
 * Books from Open Library (https://openlibrary.org/developers/api). No key needed, and the
 * search API sends CORS headers, so the browser calls it directly. A saved book is an
 * Open Library *work* (all editions of one book), identified like "OL893414W".
 */
const API = 'https://openlibrary.org/search.json'
const FIELDS = 'key,title,author_name,author_key,first_publish_year,cover_i,subject'
/** With `lang`, a search also gives each work's best edition in that language. */
const SEARCH_FIELDS = `${FIELDS},editions,editions.title,editions.language`

/** One document from search.json, limited to FIELDS. */
export interface OpenLibraryDoc {
  key: string
  title?: string
  author_name?: string[]
  author_key?: string[]
  first_publish_year?: number
  cover_i?: number
  subject?: string[]
  editions?: { docs?: { title?: string; language?: string[] }[] }
}

export const coverUrl = (coverId: number | undefined) =>
  coverId && coverId > 0 ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : undefined

const workId = (key: string) => key.replace(/^\/works\//, '')

const SMALL_WORDS = new Set(['the', 'and', 'for', 'from', 'with'])
/** The words of a title or search that tell it from others, without accents. */
const keywords = (s: string) =>
  new Set(
    (
      s
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? []
    ).filter((w) => w.length > 2 && !SMALL_WORDS.has(w)),
  )
const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length

/** Accented or non-Latin letters, or a word like "der" that English titles rarely have. */
const looksForeign = (title: string) =>
  /[^\p{ASCII}\p{P}\p{S}\s]/u.test(title) ||
  /\b(le|la|les|der|das|und|ein|eine|el|los|las|il|della|het|een|et)\b/i.test(title)

/**
 * A work goes by its original title: "Das geheime Leben der Bäume" for The Hidden Life of Trees.
 * This is its English edition's title where that's the better one. Edition titles are often
 * untidy, so a work already named in English keeps its own.
 */
export function englishTitle(doc: OpenLibraryDoc, query: string): string | undefined {
  const own = doc.title?.trim()
  const edition = doc.editions?.docs?.[0]
  if (!own || !edition?.title || !edition.language?.includes('eng')) return own
  // The author's name in a search says nothing about the title.
  const authors = keywords(doc.author_name?.join(' ') ?? '')
  const wanted = new Set([...keywords(query)].filter((w) => !authors.has(w)))
  const fit = (title: string) => shared(wanted, keywords(title))
  // A bilingual edition gives both titles: "El Principito / The Little Prince".
  const [title] = edition.title
    .split(' / ')
    .map((t) => t.replace(/\s+/g, ' ').replace(/\.$/, '').trim())
    .filter((t) => !/^by /i.test(t))
    .toSorted((a, b) => fit(b) - fit(a))
  if (!title || fit(title) < fit(own)) return own
  const translated = looksForeign(own) || shared(keywords(own), keywords(title)) === 0
  return translated ? title : own
}

function toResult(doc: OpenLibraryDoc): SearchResult {
  return {
    sourceId: workId(doc.key),
    type: 'book',
    title: doc.title?.trim() || 'Untitled',
    year: doc.first_publish_year,
    coverUrl: coverUrl(doc.cover_i),
    byline: doc.author_name?.join(', '),
  }
}

export function toDetails(doc: OpenLibraryDoc): ResultDetails {
  const names = doc.author_name ?? []
  const keys = doc.author_key ?? []
  // Machine tags such as "nyt:..." and "award:..." aren't subjects a person would pick.
  const subjects = [...new Set((doc.subject ?? []).filter((s) => !s.includes(':')))].slice(0, 30)
  return {
    ...toResult(doc),
    externalIds: { openLibrary: workId(doc.key) },
    credits: names.map((name, i) => ({
      name,
      role: 'author',
      externalIds: keys[i] ? { openLibrary: keys[i] } : {},
    })),
    subjects,
  }
}

type Found = SearchResult & { subjects: string[] }
/** Ways through Open Library besides a search, the most wanted by its readers first. */
interface Shelves {
  underSubject(subject: string, signal?: AbortSignal): Promise<Found[]>
  byAuthor(name: string, signal?: AbortSignal): Promise<Found[]>
  /** The subjects a book is under; none when it isn't there. */
  subjectsOf(title: string, author: string, signal?: AbortSignal): Promise<string[]>
}
const FOR_CHILDREN = /juvenile|children|picture book/i

export function createOpenLibrary(getJson: GetJson): Provider & Shelves {
  async function query(params: Record<string, string>, ttlMs: number, signal?: AbortSignal) {
    const url = `${API}?${new URLSearchParams({ fields: FIELDS, ...params })}`
    const body = await getJson<{ docs?: OpenLibraryDoc[] }>(url, { ttlMs, signal })
    return (body.docs ?? []).filter((d) => typeof d.key === 'string' && d.key.startsWith('/works/'))
  }

  async function shelf(field: string, name: string, limit: string, signal?: AbortSignal) {
    const q = `${field}:"${name.replace(/["\\]/g, ' ')}" language:eng`
    const params = { q, limit, sort: 'readinglog', lang: 'en', fields: SEARCH_FIELDS }
    return (await query(params, 7 * DAY, signal))
      .filter((doc) => !doc.subject?.some((s) => FOR_CHILDREN.test(s)))
      .map((doc) => ({
        ...toResult({ ...doc, title: englishTitle(doc, '') }),
        subjects: toDetails(doc).subjects,
      }))
  }

  return {
    id: 'open-library',
    name: 'Open Library',
    attribution: 'Book data and covers from Open Library',
    homepage: 'https://openlibrary.org',
    type: 'book',
    idsFor: (sourceId) => ({ openLibrary: sourceId }),

    async search(q, signal) {
      const params = { q, limit: '20', lang: 'en', fields: SEARCH_FIELDS }
      return (await query(params, DAY, signal)).map((doc) =>
        toResult({ ...doc, title: englishTitle(doc, q) }),
      )
    },

    underSubject: (subject, signal) => shelf('subject', subject, '25', signal),
    byAuthor: (name, signal) => shelf('author', name, '10', signal),

    async subjectsOf(title, author, signal) {
      const params = { title, author, limit: '1' }
      const [doc] = await query(params, 30 * DAY, signal)
      return doc ? toDetails(doc).subjects : []
    },

    async getDetails(sourceId, signal) {
      if (!/^OL\d+W$/.test(sourceId)) throw new Error(`Not an Open Library work ID: ${sourceId}`)
      const [doc] = await query({ q: `key:/works/${sourceId}`, limit: '1' }, 7 * DAY, signal)
      if (!doc) throw new Error(`Open Library has no work ${sourceId}`)
      return toDetails(doc)
    },
  }
}

export const openLibrary = createOpenLibrary(
  createFetcher({ source: 'Open Library', minIntervalMs: 250, cache: defaultCache() }),
)
