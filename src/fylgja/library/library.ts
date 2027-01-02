import type { SqlJsStatic } from 'sql.js'
import {
  FLAGGED_GROUP,
  LOOSE_CATEGORIES,
  type ArticleGoal,
  type ExternalIds,
  type FieldDef,
  type FieldValues,
  type Goal,
  type Item,
  type ListTopic,
  type MediaType,
  type Ownership,
  type Person,
  type Progress,
  type Quote,
  type QuoteOwner,
  type ReadDates,
  type Reading,
  type ReadingList,
  type RefreshableField,
  type Role,
  type Series,
} from '../model/types.ts'
import type { ResultDetails } from '../sources/provider.ts'
import type { FileStore } from '../storage/fileStore.ts'
import {
  ARTICLES_DIR,
  FIELDS_DIR,
  GOALS_DIR,
  ITEMS_DIR,
  PEOPLE_DIR,
  READINGS_DIR,
  LISTS_DIR,
  articlePath,
  fieldPath,
  goalPath,
  itemPath,
  parseArticle,
  parseField,
  parseGoal,
  parseItem,
  parsePerson,
  parseReading,
  parseList,
  personPath,
  readingPath,
  listPath,
  toFileText,
} from '../storage/files.ts'
import { listOf } from './articles.ts'
import { SqlIndex, type ItemFilter, type ItemRow, type TagCount } from './sqlIndex.ts'

/** A file that couldn't be read at launch. It stays on disk untouched. */
export interface LoadProblem {
  path: string
  message: string
}

export interface LibraryOptions {
  now?: () => Date
  newId?: () => string
}

/** What the user can change on an essay, poem or talk. Empty text clears a field. */
/** What the user can change on a reading list. A new section or entry has an empty ID. */
export type ListPatch = Partial<
  Pick<ReadingList, 'title' | 'about' | 'stage' | 'sections' | 'entries'>
>

export type ReadingPatch = Partial<
  Pick<Reading, 'title' | 'by' | 'kind' | 'link' | 'file' | 'about' | 'fields'>
>

/** What the user can change on an item. `null` clears an optional field. */
export interface ItemPatch {
  status?: Item['status']
  rating?: number | null
  notes?: string | null
  tags?: string[]
  ownership?: Ownership | null
  best?: boolean
  link?: string | null
  /** Replaces the choices in the fields named here and leaves other fields alone. */
  fields?: FieldValues
  /** Replaces everyone credited, matching names to people already in the library. */
  credits?: NamedCredit[]
  title?: string
  year?: number | null
  coverUrl?: string | null
  review?: string | null
  pages?: number | null
  series?: Series | null
  reads?: ReadDates[]
  /** How far the user has got, typed by hand. */
  progress?: Pick<Progress, 'percent' | 'page'> | null
}

/** A book in Urdr's reader, as its shelf knows it. */
export interface ReadableBook {
  bookId: string
  title: string
  authors: string[]
}

/** A local calendar day, `YYYY-MM-DD`. */
export function localDay(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

export interface NamedCredit {
  name: string
  role: Role
}

/** A quote as typed. With an `id` it replaces that quote; without, it's added. */
export interface QuoteDraft {
  id?: string
  text: string
  location?: string
  note?: string
  fields?: FieldValues
  /** Left out, an edited quote keeps the ones it has. Null takes its line away. */
  source?: Quote['source']
  passage?: Quote['passage'] | null
}

/** A quote with whatever it's kept with: an item or a person. */
export type SavedQuote = { quote: Quote; owner: QuoteOwner } & (
  { item: Item; person?: undefined } | { person: Person; item?: undefined }
)

const itemOwner = (id: string): QuoteOwner => ({ kind: 'item', id })

/**
 * A category a book can be put in: one of the loose ones (stored as tags), or an option in one of
 * the user's groups (a multiselect field).
 */
export interface CategoryRef {
  /** The group's field ID; left out for a loose category. */
  fieldId?: string
  name: string
}

/** Whether the item itself, not just a quote from it, is in the category. */
export const inCategory = (item: Item, { fieldId, name }: CategoryRef) =>
  ((fieldId ? item.fields?.[fieldId] : item.tags) ?? []).some((c) => fold(c) === fold(name))

/** One row of an import, already read into the library's terms. */
export interface ImportRecord {
  type: MediaType
  title: string
  year?: number
  credits: NamedCredit[]
  status: Item['status']
  ownership?: Ownership
  best?: boolean
  link?: string
  coverUrl?: string
  externalIds?: ExternalIds
  notes?: string
  tags: string[]
  rating?: number
  review?: string
  pages?: number
  series?: Series
  reads?: Omit<ReadDates, 'id'>[]
  /** When it was added to the list it comes from. */
  addedAt?: string
  /** Field name, not ID, to options. Missing fields and options are made. */
  fields: Record<string, string[]>
}

/** What to do with imported rows. */
export interface ImportChoices {
  /** Add rows that aren't in the library. */
  add: boolean
  /** Give items already there what the file knows and they don't. Nothing is overwritten. */
  fill: boolean
}

export interface ImportResult {
  added: number
  /** Titles already there that gained something. */
  filled: string[]
  /** Titles left as they were. */
  skipped: string[]
}

export interface PersonRow {
  person: Person
  count: number
}

export interface ManualItem {
  type: MediaType
  title: string
  year?: number
  /** Creator names in order: authors, artists or directors. */
  people: string[]
  coverUrl?: string
}

/** The role a creator gets on a manually added item. */
export const CREATOR_ROLE: Record<MediaType, Role> = {
  book: 'author',
  album: 'artist',
  movie: 'director',
}

export const MAX_TAG_LENGTH = 40

/** Trims tags, folds runs of spaces, and drops empty ones and case-insensitive repeats. */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tags) {
    const tag = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TAG_LENGTH).trim()
    const key = tag.toLocaleLowerCase()
    if (tag && !seen.has(key)) {
      seen.add(key)
      out.push(tag)
    }
  }
  return out
}

export const MAX_OPTION_LENGTH = 80

const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim()
const fold = (s: string) => s.toLocaleLowerCase()
const lastName = (name: string) =>
  name
    .replace(/\s*\(.*\)$/, '')
    .split(' ')
    .at(-1) ?? name
/** What makes two imported rows the same item. */
const titleKey = (title: string, name = '') => `${fold(cleanName(title))}\n${fold(cleanName(name))}`
const withoutSubtitle = (title: string) => title.split(/:\s/)[0]!

/** Letters and digits only, so "Le Guin, U.K." and "LE GUIN U K" read the same. */
const plainWords = (s: string) =>
  fold(s.normalize('NFKD').replace(/\p{M}/gu, ''))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
/** A title's words, without the article in front: files say "Hobbit" for "The Hobbit". */
const titleWords = (s: string) => plainWords(s).replace(/^(the|an?) (?=.)/, '')
/** First and last name: files often leave out middle names, or run initials together. */
const personKey = (name: string) => {
  const words = plainWords(name).split(' ')
  return words.length > 1 ? `${words[0]} ${words.at(-1)}` : words[0]!
}
/** "Volume 2" and the like: a different book, not a subtitle. */
const NUMBERED = /\b(vol|volume|book|part)\.? (\d+|[ivx]+|one|two|three|four|five)\b/i

/** The same title, or the same but for a subtitle that only one of them gives. */
function sameTitle(a: string, b: string): boolean {
  if (titleWords(a) === titleWords(b)) return true
  const [shortA, shortB] = [withoutSubtitle(a), withoutSubtitle(b)]
  if (titleWords(shortA) !== titleWords(shortB)) return false
  return (shortA === a || shortB === b) && !NUMBERED.test(a) && !NUMBERED.test(b)
}

/** Everyone in the shorter list is in the longer one, and there's someone in it. */
function samePeople(a: string[], b: string[]): boolean {
  const [fewer, more] = [a.map(personKey), b.map(personKey)].toSorted((x, y) => x.length - y.length)
  return fewer!.length > 0 && fewer!.every((name) => more!.includes(name))
}

/** Tidies option names as tags are tidied, but allows longer ones. */
export function normalizeOptions(options: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of options) {
    const name = cleanName(raw).slice(0, MAX_OPTION_LENGTH).trim()
    if (name && !seen.has(fold(name))) {
      seen.add(fold(name))
      out.push(name)
    }
  }
  return out
}

/** Changes every option list, dropping fields left with nothing. */
function mapFields(
  fields: FieldValues | undefined,
  change: (fieldId: string, values: string[]) => string[],
): FieldValues | undefined {
  const out: FieldValues = {}
  for (const [id, values] of Object.entries(fields ?? {})) {
    const next = normalizeOptions(change(id, values))
    if (next.length) out[id] = next
  }
  return Object.keys(out).length ? out : undefined
}

export class ValidationError extends Error {}

function checkYear(year: number | null | undefined) {
  if (year != null && !(Number.isInteger(year) && year >= 0 && year <= 9999))
    throw new ValidationError('The year must be a whole number up to 9999.')
}

function checkPages(pages: number | null | undefined) {
  if (pages != null && !(Number.isInteger(pages) && pages > 0 && pages < 100_000))
    throw new ValidationError('The number of pages must be a whole number.')
}

function checkReads(reads: Omit<ReadDates, 'id'>[]) {
  for (const { started, finished } of reads) {
    for (const d of [started, finished])
      if (d !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(d))
        throw new ValidationError('A date needs a year, a month and a day.')
    if (started && finished && finished < started)
      throw new ValidationError('A book can’t be finished before it was started.')
  }
}

const readOrder = (r: ReadDates) => r.finished ?? r.started ?? '9999'

function checkUrl(url: string | null | undefined, what = 'The cover') {
  if (url == null || url === '') return
  let ok = false
  try {
    ok = ['http:', 'https:'].includes(new URL(url).protocol)
  } catch {
    ok = false
  }
  if (!ok) throw new ValidationError(`${what} must be an http or https address.`)
}

/**
 * The user's library: files as the source of truth, the SQLite index for reading. Every
 * change writes the files first and then updates the index, so the index can always be
 * rebuilt from the files.
 */
export class Library {
  problems: LoadProblem[] = []
  private readonly fs: FileStore
  private readonly index: SqlIndex
  private readonly now: () => Date
  private readonly newId: () => string
  private readonly listeners = new Set<() => void>()
  /** The parsed files, so an edit rewrites a whole file without reading it back. */
  private readonly itemFiles = new Map<string, Item>()
  private readonly personFiles = new Map<string, Person>()
  private readonly fieldFiles = new Map<string, FieldDef>()
  private readonly goalFiles = new Map<string, Goal>()
  private readonly readingFiles = new Map<string, Reading>()
  private readonly listFiles = new Map<string, ReadingList>()
  private fieldsCache: FieldDef[] | null = null
  private categoriesCache: TagCount[] | null = null
  private peopleCache: PersonRow[] | null = null
  private authorsCache: PersonRow[] | null = null
  private itemsCache: ItemRow[] | null = null
  private tagsCache: TagCount[] | null = null
  private changes = 0
  /** Writes run one at a time, so two quick saves can't both create the same person. */
  private queue: Promise<unknown> = Promise.resolve()

  private constructor(fs: FileStore, index: SqlIndex, options: LibraryOptions) {
    this.fs = fs
    this.index = index
    this.now = options.now ?? (() => new Date())
    this.newId = options.newId ?? (() => crypto.randomUUID())
  }

  /** Reads every file and builds a fresh index from them. */
  static async open(fs: FileStore, SQL: SqlJsStatic, options: LibraryOptions = {}) {
    const library = new Library(fs, SqlIndex.create(SQL), options)
    await library.load(FIELDS_DIR, parseField, (f) => library.fieldFiles.set(f.id, f))
    await library.load(GOALS_DIR, parseGoal, (g) => library.goalFiles.set(g.id, g))
    await library.load(READINGS_DIR, parseReading, (r) => library.readingFiles.set(r.id, r))
    await library.load(LISTS_DIR, parseList, (l) => library.listFiles.set(l.id, l))
    await library.load(PEOPLE_DIR, parsePerson, (p) => library.putPerson(p))
    await library.load(ITEMS_DIR, parseItem, (i) => library.putItem(i))
    const articles: ArticleGoal[] = []
    await library.load(ARTICLES_DIR, parseArticle, (a) => articles.push(a))
    for (const article of articles) await library.takeIn(article)
    return library
  }

  private async load<T extends { id: string }>(
    dir: string,
    parse: (text: string) => T,
    put: (record: T) => void,
  ) {
    const names = (await this.fs.list(dir)).filter((n) => n.endsWith('.json')).toSorted()
    const texts = await this.readAll(names.map((n) => `${dir}/${n}`))
    for (const [i, name] of names.entries()) {
      const path = `${dir}/${name}`
      try {
        const text = texts[i]
        if (text instanceof Error) throw text
        const record = parse(text ?? '')
        if (`${record.id}.json` !== name) throw new Error(`its id is "${record.id}"`)
        put(record)
      } catch (e) {
        this.problems.push({ path, message: e instanceof Error ? e.message : String(e) })
      }
    }
  }

  /** Many at a time: a browser takes a moment over each file, and a library has thousands. */
  private async readAll(paths: string[]): Promise<(string | null | Error)[]> {
    const out: (string | null | Error)[] = []
    let next = 0
    const reader = async () => {
      while (next < paths.length) {
        const i = next++
        out[i] = await this.fs
          .read(paths[i])
          .catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))))
      }
    }
    await Promise.all(Array.from({ length: 32 }, reader))
    return out
  }

  private putPerson(p: Person) {
    this.personFiles.set(p.id, p)
    this.index.putPerson(p)
  }

  private putItem(item: Item) {
    this.itemFiles.set(item.id, item)
    this.index.putItem(item)
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Goes up by one on every change; a cheap snapshot for React. */
  version = () => this.changes

  private changed() {
    this.changes++
    this.itemsCache = null
    this.tagsCache = null
    this.fieldsCache = null
    this.peopleCache = null
    this.authorsCache = null
    this.categoriesCache = null
    for (const listener of this.listeners) listener()
  }

  /** Runs writes one at a time, in call order. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn)
    this.queue = run.catch(() => {})
    return run
  }

  /**
   * Runs `fn` with every other write held back, for work such as a sync that reads all files
   * and then writes some.
   */
  exclusive<T>(fn: () => Promise<T>): Promise<T> {
    return this.serial(fn)
  }

  /** Every library file and its text, as stored. Use inside `exclusive`. */
  async readFiles(): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    for (const dir of [
      FIELDS_DIR,
      GOALS_DIR,
      ARTICLES_DIR,
      READINGS_DIR,
      LISTS_DIR,
      PEOPLE_DIR,
      ITEMS_DIR,
    ]) {
      const names = (await this.fs.list(dir)).filter((n) => n.endsWith('.json'))
      const paths = names.map((n) => `${dir}/${n}`)
      for (const [i, text] of (await this.readAll(paths)).entries()) {
        // A sync that took an unreadable file for a deleted one would delete it everywhere.
        if (text instanceof Error) throw text
        if (text !== null) out.set(paths[i], text)
      }
    }
    return out
  }

  /** Whether these files still are as `readFiles` found them. Use inside `exclusive`. */
  async isUnchanged(read: Map<string, string>, paths: string[]): Promise<boolean> {
    const texts = await this.readAll(paths)
    return paths.every((path, i) => texts[i] === (read.get(path) ?? null))
  }

  /**
   * Writes files that came from elsewhere (a sync) and brings the index up to date. Use
   * inside `exclusive`. A file that can't be read is still written, and listed in `problems`.
   */
  async applyFiles(changes: { path: string; content: string | null }[]): Promise<void> {
    for (const { path, content } of changes) {
      if (content === null) await this.fs.remove(path)
      else await this.fs.write(path, content)
    }
    const articles: ArticleGoal[] = []
    for (const { path, content } of changes) {
      this.problems = this.problems.filter((p) => p.path !== path)
      const [dir, name = ''] = path.split('/')
      const id = name.replace(/\.json$/, '')
      try {
        if (dir === FIELDS_DIR) {
          if (content === null) this.fieldFiles.delete(id)
          else {
            const field = parseField(content)
            if (field.id !== id) throw new Error(`its id is "${field.id}"`)
            this.fieldFiles.set(id, field)
          }
        } else if (dir === GOALS_DIR) {
          if (content === null) this.goalFiles.delete(id)
          else {
            const goal = parseGoal(content)
            if (goal.id !== id) throw new Error(`its id is "${goal.id}"`)
            this.goalFiles.set(id, goal)
          }
        } else if (dir === ARTICLES_DIR) {
          if (content !== null) {
            const article = parseArticle(content)
            if (article.id !== id) throw new Error(`its id is "${article.id}"`)
            articles.push(article)
          }
        } else if (dir === READINGS_DIR) {
          if (content === null) this.readingFiles.delete(id)
          else {
            const reading = parseReading(content)
            if (reading.id !== id) throw new Error(`its id is "${reading.id}"`)
            this.readingFiles.set(id, reading)
          }
        } else if (dir === LISTS_DIR) {
          if (content === null) this.listFiles.delete(id)
          else {
            const list = parseList(content)
            if (list.id !== id) throw new Error(`its id is "${list.id}"`)
            this.listFiles.set(id, list)
          }
        } else if (dir === PEOPLE_DIR) {
          if (content === null) {
            this.personFiles.delete(id)
            this.index.removePerson(id)
          } else {
            const person = parsePerson(content)
            if (person.id !== id) throw new Error(`its id is "${person.id}"`)
            this.putPerson(person)
          }
        } else if (dir === ITEMS_DIR) {
          if (content === null) {
            this.itemFiles.delete(id)
            this.index.removeItem(id)
          } else {
            const item = parseItem(content)
            if (item.id !== id) throw new Error(`its id is "${item.id}"`)
            this.putItem(item)
          }
        }
      } catch (e) {
        this.problems.push({ path, message: e instanceof Error ? e.message : String(e) })
      }
    }
    // Once any lists and readings that came with them are in.
    for (const article of articles) await this.takeIn(article)
    if (changes.length) this.changed()
  }

  /** All saved items, newest first. The same array until the library changes. */
  items = (): ItemRow[] => (this.itemsCache ??= this.index.listItems())

  /** Items matching a filter, in the filter's order. */
  query(filter: ItemFilter): ItemRow[] {
    return this.index.listItems(filter)
  }

  /** Every tag in use, with how many items carry it. */
  tags = (): TagCount[] => (this.tagsCache ??= this.index.listTags())

  /** The user's own fields, oldest first. */
  fields = (): FieldDef[] =>
    (this.fieldsCache ??= [...this.fieldFiles.values()]
      .filter((f) => f.id !== LOOSE_CATEGORIES)
      .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name)))

  /** What the user says belongs in a category; empty when they haven't. */
  descriptionOf({ fieldId, name }: CategoryRef): string {
    const all = this.fieldFiles.get(fieldId ?? LOOSE_CATEGORIES)?.descriptions ?? {}
    return Object.entries(all).find(([c]) => fold(c) === fold(name))?.[1] ?? ''
  }

  /** Says what belongs in categories of one group, or of none. An empty text takes it back. */
  describeCategories(fieldId: string | undefined, texts: Record<string, string>): Promise<void> {
    return this.serial(async () => {
      await this.describe(fieldId, (all) => {
        for (const [name, text] of Object.entries(texts)) {
          const clean = text.trim()
          for (const c of Object.keys(all)) if (fold(c) === fold(name)) delete all[c]
          if (clean) all[name] = clean
        }
      })
      this.changed()
    })
  }

  private async describe(
    fieldId: string | undefined,
    change: (all: Record<string, string>) => void,
  ): Promise<void> {
    const stamp = this.now().toISOString()
    const field =
      this.fieldFiles.get(fieldId ?? LOOSE_CATEGORIES) ??
      (fieldId
        ? undefined
        : {
            v: 1 as const,
            id: LOOSE_CATEGORIES,
            name: 'Categories without a group',
            options: [],
            showInList: false,
            createdAt: stamp,
            updatedAt: stamp,
          })
    if (!field) return
    const all = { ...field.descriptions }
    change(all)
    if (JSON.stringify(all) === JSON.stringify(field.descriptions ?? {})) return
    await this.writeField({
      ...field,
      descriptions: Object.keys(all).length ? all : undefined,
      updatedAt: stamp,
    })
  }

  /** Has a category's description go along when it's renamed or moved, or go with it. */
  private async moveDescription(from: CategoryRef, to: CategoryRef | null) {
    const text = this.descriptionOf(from)
    if (!text) return
    await this.describe(from.fieldId, (all) => {
      for (const c of Object.keys(all)) if (fold(c) === fold(from.name)) delete all[c]
    })
    if (to) await this.describe(to.fieldId, (all) => void (all[to.name] = text))
  }

  /** Everyone credited, by last name, with how many items credit them. */
  people = (): PersonRow[] => {
    if (this.peopleCache) return this.peopleCache
    const counts = new Map<string, number>()
    for (const item of this.itemFiles.values())
      for (const id of new Set(item.credits.map((c) => c.personId)))
        counts.set(id, (counts.get(id) ?? 0) + 1)
    return (this.peopleCache = [...this.personFiles.values()]
      .map((person) => ({ person, count: counts.get(person.id) ?? 0 }))
      .toSorted(
        (a, b) =>
          lastName(a.person.name).localeCompare(lastName(b.person.name)) ||
          a.person.name.localeCompare(b.person.name),
      ))
  }

  /**
   * Everyone credited with something other than an album, or only quoted; musicians are under
   * Music.
   */
  authors = (): PersonRow[] => {
    if (this.authorsCache) return this.authorsCache
    const ids = new Set(
      [...this.itemFiles.values()].flatMap((i) =>
        i.type === 'album' ? [] : i.credits.map((c) => c.personId),
      ),
    )
    return (this.authorsCache = this.people().filter(
      ({ person, count }) => ids.has(person.id) || (count === 0 && person.quotes),
    ))
  }

  /** Categories people are in, A to Z, with how many people are in each. */
  personCategories = (): TagCount[] => {
    if (this.categoriesCache) return this.categoriesCache
    const counts = new Map<string, TagCount>()
    for (const { person } of this.authors())
      for (const name of person.categories ?? []) {
        const seen = counts.get(fold(name))
        if (seen) seen.count++
        else counts.set(fold(name), { name, count: 1 })
      }
    return (this.categoriesCache = [...counts.values()].toSorted((a, b) =>
      a.name.localeCompare(b.name),
    ))
  }

  /**
   * Changes the categories of any number of people. A category already in use keeps its first
   * spelling, so "poet" and "Poet" don't become two.
   */
  categorize(
    personIds: Iterable<string>,
    change: (categories: string[]) => string[],
  ): Promise<void> {
    return this.serial(async () => {
      const known = new Map(this.personCategories().map((c) => [fold(c.name), c.name]))
      for (const id of new Set(personIds)) {
        const person = this.personFiles.get(id)
        if (!person) continue
        const old = person.categories ?? []
        const next = normalizeTags(change(old)).map((c) => known.get(fold(c)) ?? c)
        if (JSON.stringify(next) === JSON.stringify(old)) continue
        const saved: Person = { ...person, categories: next.length ? next : undefined }
        await this.fs.write(personPath(id), toFileText(saved))
        this.putPerson(saved)
      }
      this.changed()
    })
  }

  /** Makes a person a favorite, or takes them out. */
  flagPerson(id: string, best: boolean): Promise<void> {
    return this.serial(async () => {
      const person = this.personFiles.get(id)
      if (!person || (person.best ?? false) === best) return
      const saved: Person = { ...person, best: best || undefined }
      await this.fs.write(personPath(id), toFileText(saved))
      this.putPerson(saved)
      this.changed()
    })
  }

  /**
   * Sets what musicians play; none leaves it to their files. One known only by name, with no album
   * here, gets a record of their own.
   */
  setGenres(
    musicians: Iterable<{ id?: string; name: string }>,
    genres: readonly string[],
  ): Promise<void> {
    return this.serial(async () => {
      const next = normalizeTags([...genres])
      for (const { id, name } of musicians) {
        const found = id ?? this.index.findPersonByName(cleanName(name))
        const old: Person = (found && this.personFiles.get(found)) || {
          v: 1,
          id: this.newId(),
          name: cleanName(name),
          externalIds: {},
        }
        if (JSON.stringify(old.genres ?? []) === JSON.stringify(next)) continue
        await this.writePerson({ ...old, genres: next.length ? next : undefined })
      }
      this.changed()
    })
  }

  /** Likes someone known only by name, such as a musician with no album here, or takes it back. */
  async likeByName(name: string, liked: boolean): Promise<void> {
    let id = this.index.findPersonByName(cleanName(name))
    if (!id) {
      const person: Person = { v: 1, id: this.newId(), name: cleanName(name), externalIds: {} }
      id = person.id
      await this.serial(async () => {
        await this.fs.write(personPath(person.id), toFileText(person))
        this.putPerson(person)
      })
    }
    await this.flagPerson(id, liked)
  }

  getPerson(id: string): Person | undefined {
    return this.personFiles.get(id)
  }

  /** Every saved quote with the item it's from, newest first. */
  quotes(): { item: Item; quote: Quote }[] {
    return [...this.itemFiles.values()]
      .flatMap((item) => (item.quotes ?? []).map((quote) => ({ item, quote })))
      .toSorted((a, b) => b.quote.createdAt.localeCompare(a.quote.createdAt))
  }

  /** The same, with quotes kept with a person as well. */
  savedQuotes(): SavedQuote[] {
    const said = [...this.personFiles.values()].flatMap((person) =>
      (person.quotes ?? []).map((quote): SavedQuote => ({
        person,
        quote,
        owner: { kind: 'person', id: person.id },
      })),
    )
    const written = this.quotes().map(({ item, quote }): SavedQuote => ({
      item,
      quote,
      owner: itemOwner(item.id),
    }))
    return [...said, ...written].toSorted((a, b) =>
      b.quote.createdAt.localeCompare(a.quote.createdAt),
    )
  }

  /** Every item's whole record, for counting. */
  allItems = (): Item[] => [...this.itemFiles.values()]

  goal(year: number): number | undefined {
    return this.goalFiles.get(String(year))?.books
  }

  /** Sets how many books to read in a year; null clears it. */
  setGoal(year: number, books: number | null): Promise<void> {
    return this.serial(async () => {
      const id = String(year)
      if (books === null) {
        await this.fs.remove(goalPath(id))
        this.goalFiles.delete(id)
      } else {
        if (!(Number.isInteger(books) && books > 0 && books < 10_000))
          throw new ValidationError('A goal is a number of books, 1 or more.')
        const goal: Goal = { v: 1, id, books, updatedAt: this.now().toISOString() }
        await this.fs.write(goalPath(id), toFileText(goal))
        this.goalFiles.set(id, goal)
      }
      this.changed()
    })
  }

  /** Essays, poems, talks and the like, by title. */
  readings = (): Reading[] =>
    [...this.readingFiles.values()].toSorted((a, b) => a.title.localeCompare(b.title))

  /** Every item of the library with something chosen in a group. */
  itemsIn = (fieldId: string): Item[] =>
    [...this.itemFiles.values()].filter((i) => i.fields?.[fieldId]?.length)

  /** Adds an essay, poem or talk (no ID) or changes one. Returns its ID. */
  saveReading(id: string | null, patch: ReadingPatch): Promise<string> {
    return this.serial(async () => {
      const now = this.now().toISOString()
      const old = id === null ? undefined : this.readingFiles.get(id)
      if (id !== null && !old) throw new ValidationError('That is no longer here.')
      const { title, by, kind, link, about, fields, ...rest } = {
        ...(old ?? { v: 1 as const, id: this.newId(), title: '', createdAt: now }),
        ...patch,
      }
      if (!title.trim()) throw new ValidationError('It needs a title.')
      checkUrl(link?.trim(), 'The link')
      const reading: Reading = {
        ...rest,
        title: title.trim(),
        by: by?.trim() || undefined,
        kind: kind?.trim() || undefined,
        link: link?.trim() || undefined,
        about: about?.trim() || undefined,
        fields: await this.settleFields(fields),
        updatedAt: now,
      }
      await this.writeReading(reading)
      this.changed()
      return reading.id
    })
  }

  removeReading(id: string): Promise<void> {
    return this.serial(async () => {
      await this.fs.remove(readingPath(id))
      this.readingFiles.delete(id)
      this.changed()
    })
  }

  private async writeReading(reading: Reading) {
    await this.fs.write(readingPath(reading.id), toFileText(reading))
    this.readingFiles.set(reading.id, reading)
  }

  /** Reading lists, by title. */
  lists = (): ReadingList[] =>
    [...this.listFiles.values()].toSorted((a, b) => a.title.localeCompare(b.title))

  /**
   * Starts a reading list (no ID) or changes one. Returns its ID. A change worked out from the
   * list is given as a function, so that two in quick succession both hold.
   */
  saveList(id: string | null, change: ListPatch | ((list: ReadingList) => ListPatch)) {
    return this.serial(async (): Promise<string> => {
      const now = this.now().toISOString()
      const old = id === null ? undefined : this.listFiles.get(id)
      if (id !== null && !old) throw new ValidationError('That list is no longer here.')
      const was: ReadingList = old ?? {
        v: 1,
        id: this.newId(),
        title: '',
        sections: [],
        entries: [],
        createdAt: now,
        updatedAt: now,
      }
      const list = { ...was, ...(typeof change === 'function' ? change(was) : change) }
      list.updatedAt = now
      list.title = list.title.trim()
      list.about = list.about?.trim() || undefined
      if (!list.title) throw new ValidationError('Give the list a name.')
      list.sections = list.sections.map((s) => {
        const name = s.name.trim()
        if (!name) throw new ValidationError('A section needs a name.')
        return { ...s, id: s.id || this.newId(), name, about: s.about?.trim() || undefined }
      })
      const sections = new Set(list.sections.map((s) => s.id))
      list.entries = list.entries.map((e) => {
        const title = e.title.trim()
        if (!title) throw new ValidationError('What’s on a list needs a title.')
        return {
          ...e,
          id: e.id || this.newId(),
          title,
          by: e.by?.trim() || undefined,
          note: e.note?.trim() || undefined,
          // What was in a section that's gone stays on the list.
          section: e.section && sections.has(e.section) ? e.section : undefined,
        }
      })
      await this.writeList(list)
      this.changed()
      return list.id
    })
  }

  removeList(id: string): Promise<void> {
    return this.serial(async () => {
      await this.fs.remove(listPath(id))
      this.listFiles.delete(id)
      this.changed()
    })
  }

  private async writeList(list: ReadingList) {
    await this.fs.write(listPath(list.id), toFileText(list))
    this.listFiles.set(list.id, list)
  }

  /** Keeps an article to write as the reading list it is now. Its own file goes last of all. */
  private async takeIn(article: ArticleGoal) {
    try {
      const { list, readings } = listOf(
        article,
        [...this.readingFiles.values()],
        this.listFiles.get(article.id),
      )
      for (const reading of readings) await this.writeReading(reading)
      await this.writeList(list)
      await this.fs.remove(articlePath(article.id))
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      this.problems.push({ path: articlePath(article.id), message })
    }
  }

  /** Has the sections that draw on a category follow it where it went, or let go of it. */
  private async retopic(from: ListTopic, to: ListTopic | undefined) {
    const isFrom = (t: ListTopic | undefined) =>
      t?.group === from.group && fold(t.name) === fold(from.name)
    for (const list of this.listFiles.values())
      if (list.sections.some((s) => isFrom(s.topic)))
        await this.writeList({
          ...list,
          sections: list.sections.map((s) => (isFrom(s.topic) ? { ...s, topic: to } : s)),
          updatedAt: this.now().toISOString(),
        })
  }

  /** Items linked to a book in the reader, by the reader's ID. */
  readable(): Map<string, Item> {
    const out = new Map<string, Item>()
    for (const item of this.itemFiles.values())
      if (item.externalIds.urdr) out.set(item.externalIds.urdr, item)
    return out
  }

  /**
   * The item for a book in the reader, made if there's none. A book already in the library is
   * linked when its title and everyone credited match. The user's own files are often labelled
   * less carefully, so they're matched more loosely (see `looseMatch`); a hosted book isn't, so a
   * public-domain translation isn't taken for the one on the user's shelf.
   */
  linkReadable(book: ReadableBook): Promise<string> {
    return this.serial(async () => {
      const linked = this.findItem({ urdr: book.bookId })
      if (linked) return linked
      const title = cleanName(book.title)
      const names = (all: string[]) =>
        all
          .map((n) => fold(cleanName(n)))
          .toSorted()
          .join('\n')
      const match =
        this.allItems().find(
          (i) =>
            i.type === 'book' &&
            !i.externalIds.urdr &&
            fold(i.title) === fold(title) &&
            names(this.creditsOf(i).map((c) => c.person.name)) === names(book.authors),
        ) ?? (/^pg\d+$/.test(book.bookId) ? undefined : this.looseMatch(title, book.authors))
      if (match) {
        await this.writeItem({
          ...match,
          externalIds: { ...match.externalIds, urdr: book.bookId },
          updatedAt: this.now().toISOString(),
        })
        this.changed()
        return match.id
      }
      const { credits, newPeople } = this.creditNames(
        book.authors.map((name) => ({ name, role: 'author' as const })),
      )
      const item = this.newItem({
        type: 'book',
        title,
        externalIds: { urdr: book.bookId },
        credits,
      })
      await this.writeNew({ ...item, status: 'none' }, newPeople)
      return item.id
    })
  }

  /** Keeps where an album is on Bandcamp. A link the user gave it to anywhere else is left alone. */
  linkBandcamp(id: string, release: { id: string; url: string }): Promise<void> {
    return this.serial(async () => {
      const old = this.itemFiles.get(id)
      if (!old) throw new Error('That item is no longer in the library.')
      await this.writeItem({
        ...old,
        link:
          !old.link || /^https?:\/\/([^/]+\.)?bandcamp\.com(\/|$)/i.test(old.link)
            ? release.url
            : old.link,
        externalIds: { ...old.externalIds, bandcamp: release.id },
        updatedAt: this.now().toISOString(),
      })
      this.changed()
    })
  }

  /**
   * The book one of the user's files is likely to be, when its label leaves out or adds a subtitle
   * or some of the people. Only when no other book by them shares its main title, with a file or
   * without, and never one whose translator the file doesn't name.
   */
  private looseMatch(title: string, authors: string[]): Item | undefined {
    const named = new Set(authors.map(personKey))
    const main = titleWords(withoutSubtitle(title))
    const near = this.allItems().filter(
      (i) =>
        i.type === 'book' &&
        titleWords(withoutSubtitle(i.title)) === main &&
        samePeople(
          this.creditsOf(i).map((c) => c.person.name),
          authors,
        ),
    )
    const [only] = near
    if (near.length !== 1 || !only || only.externalIds.urdr) return undefined
    if (!sameTitle(only.title, title)) return undefined
    const translators = this.creditsOf(only).filter((c) => c.role === 'translator')
    return translators.every((c) => named.has(personKey(c.person.name))) ? only : undefined
  }

  /**
   * Notes how far the reader has got. Beginning a book marks it as being read, and reaching the
   * end marks it read. A book already read stays read when it's opened again.
   */
  recordReading(id: string, progress: Progress): Promise<void> {
    return this.serial(async () => {
      const old = this.itemFiles.get(id)
      if (!old || (old.progress && old.progress.updatedAt >= progress.updatedAt)) return
      if (old.status === 'done') return
      const day = localDay(new Date(progress.updatedAt))
      const next: Item = { ...old, progress }
      const begun = old.status === 'none' || old.status === 'todo'
      if (begun) next.status = 'in-progress'
      // Only near the start is this the day it was started.
      if (begun && progress.percent <= 5 && !old.reads?.some((r) => !r.finished))
        next.reads = [...(old.reads ?? []), { id: this.newId(), started: day }]
      if (progress.percent >= 99) {
        next.status = 'done'
        next.reads = this.closeRead(next.reads, day)
      }
      await this.writeItem({ ...next, updatedAt: this.now().toISOString() })
      this.changed()
    })
  }

  /**
   * Takes back that an item is being read, when its bookmark is taken out. One barely begun loses the
   * start date it was given for that; other dates and a finished book stay.
   */
  forgetReading(id: string): Promise<void> {
    return this.serial(async () => {
      const old = this.itemFiles.get(id)
      if (!old?.progress) return
      const next: Item = { ...old, progress: undefined }
      if (old.status === 'in-progress') {
        next.status = 'none'
        if (old.progress.percent <= 5) {
          const reads = old.reads?.filter((r) => r.finished)
          next.reads = reads?.length ? reads : undefined
        }
      }
      await this.writeItem({ ...next, updatedAt: this.now().toISOString() })
      this.changed()
    })
  }

  /** Puts a finish date on the read that's open, or adds one that has only a finish date. */
  private closeRead(reads: ReadDates[] = [], day: string): ReadDates[] {
    const open = reads.findLast((r) => !r.finished)
    return open
      ? reads.map((r) => (r === open ? { ...r, finished: day } : r))
      : [...reads, { id: this.newId(), finished: day }]
  }

  /** Adds a quote saved elsewhere, such as in the reader, under its own ID. */
  addQuote(itemId: string, quote: Quote): Promise<void> {
    return this.serial(async () => {
      const item = this.itemFiles.get(itemId)
      if (!item || item.quotes?.some((q) => q.id === quote.id)) return
      await this.writeItem({
        ...item,
        quotes: [...(item.quotes ?? []), quote],
        updatedAt: this.now().toISOString(),
      })
      this.changed()
    })
  }

  getItem(id: string): Item | undefined {
    return this.itemFiles.get(id)
  }

  /** The item's credited people, in order, with their roles. */
  creditsOf(item: Item): { person: Person; role: Role }[] {
    return item.credits.flatMap(({ personId, role }) => {
      const person = this.personFiles.get(personId)
      return person ? [{ person, role }] : []
    })
  }

  /** The saved item that matches any of these source IDs. */
  findItem(ids: ExternalIds): string | undefined {
    for (const [source, value] of Object.entries(ids) as [keyof ExternalIds, string][])
      if (value) {
        const id = this.index.findByExternalId('item', source, value)
        if (id) return id
      }
    return undefined
  }

  private findPerson(ids: ExternalIds): string | undefined {
    for (const [source, value] of Object.entries(ids) as [keyof ExternalIds, string][])
      if (value) {
        const id = this.index.findByExternalId('person', source, value)
        if (id) return id
      }
    return undefined
  }

  /** Writes new people, then the item, then updates the index. */
  private async writeNew(item: Item, newPeople: Person[]) {
    // People first, so an item file never points at a person file that wasn't written.
    for (const p of newPeople) await this.fs.write(personPath(p.id), toFileText(p))
    await this.fs.write(itemPath(item.id), toFileText(item))
    for (const p of newPeople) this.putPerson(p)
    this.putItem(item)
    this.changed()
  }

  private newItem(
    fields: Pick<Item, 'type' | 'title' | 'year' | 'coverUrl' | 'externalIds' | 'credits'>,
  ): Item {
    const stamp = this.now().toISOString()
    return {
      v: 1,
      id: this.newId(),
      ...fields,
      status: 'todo',
      tags: [],
      editedFields: [],
      createdAt: stamp,
      updatedAt: stamp,
    }
  }

  /**
   * Copies a search result into the library. If it's already there (same source ID), returns
   * the existing item instead of making a duplicate.
   */
  save(details: ResultDetails): Promise<{ id: string; created: boolean }> {
    return this.serial(async () => {
      const existing = this.findItem(details.externalIds)
      if (existing) return { id: existing, created: false }

      const newPeople: Person[] = []
      const credits = details.credits.map(({ name, role, externalIds }) => {
        let personId = this.findPerson(externalIds)
        if (!personId) {
          personId = this.newId()
          newPeople.push({ v: 1, id: personId, name, externalIds })
        }
        return { personId, role }
      })
      const item = this.newItem({
        type: details.type,
        title: details.title,
        year: details.year,
        coverUrl: details.coverUrl,
        externalIds: details.externalIds,
        credits,
      })
      await this.writeNew(item, newPeople)
      return { id: item.id, created: true }
    })
  }

  /** Turns names into credits, matching people by name (ignoring case) before making new ones. */
  private creditNames(named: NamedCredit[]): { credits: Item['credits']; newPeople: Person[] } {
    const newPeople: Person[] = []
    const credits: Item['credits'] = []
    for (const { name: raw, role } of named) {
      const name = cleanName(raw)
      if (!name) continue
      let personId =
        this.index.findPersonByName(name) ?? newPeople.find((p) => fold(p.name) === fold(name))?.id
      if (!personId) {
        personId = this.newId()
        newPeople.push({ v: 1, id: personId, name, externalIds: {} })
      }
      if (!credits.some((c) => c.personId === personId && c.role === role))
        credits.push({ personId, role })
    }
    return { credits, newPeople }
  }

  private async writeField(field: FieldDef) {
    await this.fs.write(fieldPath(field.id), toFileText(field))
    this.fieldFiles.set(field.id, field)
  }

  private async writeItem(written: Item) {
    // Whatever puts a book among the flagged ones' categories flags it.
    const item: Item = written.fields?.[FLAGGED_GROUP]?.length
      ? { ...written, best: true }
      : written
    await this.fs.write(itemPath(item.id), toFileText(item))
    this.putItem(item)
  }

  /**
   * Tidies chosen options, spells them as the field does, and adds new ones to the field. Those of
   * a field whose file can't be read are kept as they are, for when it can.
   */
  private async settleFields(values: FieldValues | undefined): Promise<FieldValues | undefined> {
    const unread = new Set(this.problems.map((p) => p.path))
    const tidy = mapFields(values, (id, chosen) => {
      const field = this.fieldFiles.get(id)
      // Without a file, it was deleted on another device: nothing to choose from any more.
      if (!field) return unread.has(fieldPath(id)) ? chosen : []
      return chosen.map((v) => field.options.find((o) => fold(o) === fold(cleanName(v))) ?? v)
    })
    for (const [id, chosen] of Object.entries(tidy ?? {})) {
      const field = this.fieldFiles.get(id)
      if (!field) continue
      const added = chosen.filter((v) => !field.options.includes(v))
      if (added.length)
        await this.writeField({
          ...field,
          options: [...field.options, ...added],
          updatedAt: this.now().toISOString(),
        })
    }
    return tidy
  }

  private checkFieldName(name: string, exceptId?: string): string {
    const clean = cleanName(name)
    if (!clean) throw new ValidationError('A group needs a name.')
    if (this.fields().some((f) => f.id !== exceptId && fold(f.name) === fold(clean)))
      throw new ValidationError(`There’s already a group called “${clean}”.`)
    return clean
  }

  addField(input: { name: string; options?: string[]; showInList?: boolean }): Promise<FieldDef> {
    return this.serial(async () => {
      const stamp = this.now().toISOString()
      const field: FieldDef = {
        v: 1,
        id: this.newId(),
        name: this.checkFieldName(input.name),
        options: normalizeOptions(input.options ?? []),
        showInList: input.showInList ?? true,
        createdAt: stamp,
        updatedAt: stamp,
      }
      await this.writeField(field)
      this.changed()
      return field
    })
  }

  /** Renames a field, shows or hides it in the list, or adds an option at the end. */
  updateField(
    id: string,
    patch: { name?: string; showInList?: boolean; addOption?: string },
  ): Promise<void> {
    return this.serial(async () => {
      const field = this.fieldFiles.get(id)
      if (!field) return
      await this.writeField({
        ...field,
        name: patch.name === undefined ? field.name : this.checkFieldName(patch.name, id),
        showInList: patch.showInList ?? field.showInList,
        options: normalizeOptions([...field.options, patch.addOption ?? '']),
        updatedAt: this.now().toISOString(),
      })
      this.changed()
    })
  }

  /** Moves an option one place earlier. */
  moveOptionUp(id: string, option: string): Promise<void> {
    return this.serial(async () => {
      const field = this.fieldFiles.get(id)
      const at = field?.options.indexOf(option) ?? -1
      if (!field || at < 1) return
      const options = field.options.filter((o) => o !== option)
      options.splice(at - 1, 0, option)
      await this.writeField({ ...field, options, updatedAt: this.now().toISOString() })
      this.changed()
    })
  }

  /** Renames an option (or, with null, removes it) everywhere it's used. */
  changeOption(id: string, option: string, to: string | null): Promise<void> {
    return this.serial(async () => {
      const field = this.fieldFiles.get(id)
      if (!field) return
      const name = to === null ? null : normalizeOptions([to])[0]
      if (name === undefined) throw new ValidationError('A category needs a name.')
      if (name === option) return
      if (name !== null && field.options.some((o) => o !== option && fold(o) === fold(name)))
        throw new ValidationError(`There’s already a category called “${name}”.`)
      const swap = (values: string[]) =>
        values.flatMap((v) => (fold(v) !== fold(option) ? [v] : name === null ? [] : [name]))
      await this.rewriteField(id, swap)
      await this.writeField({
        ...field,
        options: swap(field.options),
        updatedAt: this.now().toISOString(),
      })
      await this.moveDescription(
        { fieldId: id, name: option },
        name === null ? null : { fieldId: id, name },
      )
      await this.retopic(
        { group: id, name: option },
        name === null ? undefined : { group: id, name },
      )
      this.changed()
    })
  }

  /** Deletes a field and every choice made in it. */
  removeField(id: string): Promise<void> {
    return this.serial(async () => {
      await this.rewriteField(id, () => [])
      await this.fs.remove(fieldPath(id))
      this.fieldFiles.delete(id)
      this.changed()
    })
  }

  /** Applies a change to one field's choices on everything that uses it. */
  private async rewriteField(fieldId: string, change: (values: string[]) => string[]) {
    const one = (id: string, values: string[]) => (id === fieldId ? change(values) : values)
    const stamp = this.now().toISOString()
    for (const item of this.itemFiles.values()) {
      if (!item.fields?.[fieldId] && !item.quotes?.some((q) => q.fields?.[fieldId])) continue
      await this.writeItem({
        ...item,
        fields: mapFields(item.fields, one),
        quotes: item.quotes?.map((q) =>
          q.fields?.[fieldId] ? { ...q, fields: mapFields(q.fields, one), updatedAt: stamp } : q,
        ),
        updatedAt: stamp,
      })
    }
    for (const reading of this.readingFiles.values())
      if (reading.fields?.[fieldId])
        await this.writeReading({
          ...reading,
          fields: mapFields(reading.fields, one),
          updatedAt: stamp,
        })
    for (const person of this.personFiles.values()) {
      if (!person.quotes?.some((q) => q.fields?.[fieldId])) continue
      await this.writePerson({
        ...person,
        quotes: person.quotes.map((q) =>
          q.fields?.[fieldId] ? { ...q, fields: mapFields(q.fields, one), updatedAt: stamp } : q,
        ),
      })
    }
  }

  /** How many items, readings or quotes use each of a field's options. */
  optionCounts(fieldId: string): Map<string, number> {
    const counts = new Map<string, number>()
    for (const item of this.itemFiles.values())
      for (const fields of [item.fields, ...(item.quotes ?? []).map((q) => q.fields)])
        for (const v of fields?.[fieldId] ?? []) counts.set(v, (counts.get(v) ?? 0) + 1)
    for (const reading of this.readingFiles.values())
      for (const v of reading.fields?.[fieldId] ?? []) counts.set(v, (counts.get(v) ?? 0) + 1)
    for (const person of this.personFiles.values())
      for (const q of person.quotes ?? [])
        for (const v of q.fields?.[fieldId] ?? []) counts.set(v, (counts.get(v) ?? 0) + 1)
    return counts
  }

  /** The person with this name, made if there's none, so something they said can be kept. */
  async personNamed(typed: string): Promise<string> {
    const name = cleanName(typed)
    if (!name) throw new ValidationError('Who said it?')
    return this.serial(async () => {
      const known = this.index.findPersonByName(name)
      if (known) return known
      const person: Person = { v: 1, id: this.newId(), name, externalIds: {} }
      await this.writePerson(person)
      this.changed()
      return person.id
    })
  }

  private async writePerson(person: Person) {
    await this.fs.write(personPath(person.id), toFileText(person))
    this.putPerson(person)
  }

  private quotesOf({ kind, id }: QuoteOwner): Quote[] | null {
    const holder = kind === 'item' ? this.itemFiles.get(id) : this.personFiles.get(id)
    return holder ? (holder.quotes ?? []) : null
  }

  private async writeQuotes({ kind, id }: QuoteOwner, list: Quote[]) {
    const quotes = list.length ? list : undefined
    if (kind === 'item') {
      const updatedAt = this.now().toISOString()
      await this.writeItem({ ...this.itemFiles.get(id)!, quotes, updatedAt })
      return
    }
    await this.writePerson({ ...this.personFiles.get(id)!, quotes })
    // Someone who was only here for that quote goes with it.
    if (!quotes) await this.dropUncredited([{ personId: id, role: 'author' }])
  }

  saveQuote(owner: string | QuoteOwner, draft: QuoteDraft): Promise<void> {
    const place = typeof owner === 'string' ? itemOwner(owner) : owner
    return this.serial(async () => {
      const list = this.quotesOf(place)
      if (!list) throw new Error('What this quote is with is no longer in the library.')
      const text = draft.text.trim()
      if (!text) throw new ValidationError('A quote needs some text.')
      const stamp = this.now().toISOString()
      const old = list.find((q) => q.id === draft.id)
      const quote: Quote = {
        id: old?.id ?? this.newId(),
        text,
        location: draft.location?.trim() || undefined,
        note: draft.note?.trim() || undefined,
        fields: await this.settleFields(draft.fields),
        source: draft.source ?? old?.source,
        passage: draft.passage === undefined ? old?.passage : (draft.passage ?? undefined),
        createdAt: old?.createdAt ?? stamp,
        updatedAt: stamp,
      }
      await this.writeQuotes(
        place,
        old ? list.map((q) => (q.id === old.id ? quote : q)) : [...list, quote],
      )
      this.changed()
    })
  }

  /**
   * Attaches a quote to another book or person, or to a line of the book it's with. Its line is
   * whatever `passage` says, since the old one means nothing in another book.
   */
  attachQuote(
    from: QuoteOwner,
    quoteId: string,
    to: QuoteOwner,
    passage?: Quote['passage'],
    /** Where it is, for a quote that doesn't say. */
    location?: string,
  ): Promise<void> {
    return this.serial(async () => {
      const list = this.quotesOf(from)
      const old = list?.find((q) => q.id === quoteId)
      const target = this.quotesOf(to)
      if (!list || !old || !target)
        throw new Error('That quote, or what it was going to, is no longer in the library.')
      const quote: Quote = {
        ...old,
        passage,
        location: old.location ?? location,
        updatedAt: this.now().toISOString(),
      }
      if (from.kind === to.kind && from.id === to.id)
        await this.writeQuotes(
          from,
          list.map((q) => (q.id === quoteId ? quote : q)),
        )
      else {
        // The new place first, so stopping halfway loses nothing.
        await this.writeQuotes(to, [...target, quote])
        await this.writeQuotes(
          from,
          list.filter((q) => q.id !== quoteId),
        )
      }
      this.changed()
    })
  }

  removeQuote(owner: string | QuoteOwner, quoteId: string): Promise<void> {
    const place = typeof owner === 'string' ? itemOwner(owner) : owner
    return this.serial(async () => {
      const list = this.quotesOf(place)
      if (!list?.some((q) => q.id === quoteId)) return
      await this.writeQuotes(
        place,
        list.filter((q) => q.id !== quoteId),
      )
      this.changed()
    })
  }

  /**
   * Adds many items at once. A row whose title and first creator are already in the library is
   * never overwritten, so the same file can be imported again safely, including after an import
   * that was cut short. At most, an item with no link or cover is given the file's.
   */
  importMany(
    records: ImportRecord[],
    newFields: { name: string; showInList: boolean }[] = [],
    onProgress: (done: number) => void = () => {},
    choices: ImportChoices = { add: true, fill: false },
  ): Promise<ImportResult> {
    return this.serial(async () => {
      for (const r of records) {
        if (!r.title.trim()) throw new ValidationError('Every row needs a title.')
        checkYear(r.year)
        checkUrl(r.link, `The link for “${r.title}”`)
        checkUrl(r.coverUrl, `The cover for “${r.title}”`)
        checkPages(r.pages)
        checkReads(r.reads ?? [])
      }
      const before = new Map(
        this.allItems().map((i) => [titleKey(i.title, this.creditsOf(i)[0]?.person.name), i]),
      )
      const have = new Map<string, Item | null>(before)
      /**
       * The item a row is about: by source ID, then title, then title with the subtitle left off
       * one side ("Rooted" and "Rooted: Life at the Crossroads…"), always with the same author.
       * The last is a guess, so only for books here before this import, and not when the years
       * say otherwise ("Sapiens" and "Sapiens: A Graphic History").
       */
      const keyFor = (r: ImportRecord): string => {
        const byId = this.findItem(r.externalIds ?? {})
        const known = byId ? this.itemFiles.get(byId) : undefined
        if (known) return titleKey(known.title, this.creditsOf(known)[0]?.person.name)
        const name = r.credits[0]?.name
        const exact = titleKey(r.title, name)
        if (have.has(exact)) return exact
        const sameYear = (i: Item) =>
          i.year === undefined || r.year === undefined || Math.abs(i.year - r.year) <= 1
        const short = titleKey(withoutSubtitle(r.title), name)
        if (short !== exact) {
          const plain = before.get(short)
          return plain && sameYear(plain) ? short : exact
        }
        const longer = [...before.values()].filter(
          (i) =>
            sameYear(i) &&
            titleKey(withoutSubtitle(i.title), this.creditsOf(i)[0]?.person.name) === exact,
        )
        return longer.length === 1
          ? titleKey(longer[0]!.title, this.creditsOf(longer[0]!)[0]?.person.name)
          : exact
      }
      const skipped: string[] = []
      const fills = new Map<string, Item>()
      const fresh = records.filter((r) => {
        const k = keyFor(r)
        const old = have.get(k)
        if (old !== undefined || !choices.add) {
          const filled = choices.fill && old ? this.fillBlanks(old, r) : null
          if (filled) {
            fills.set(filled.id, filled)
            have.set(k, filled)
          } else skipped.push(r.title)
          return false
        }
        have.set(k, null)
        return true
      })

      // Fields first, then people, so no item file points at something not yet written.
      const ids = new Map<string, string>()
      const names = new Set(fresh.flatMap((r) => Object.keys(r.fields)))
      const wanted = [
        ...newFields.filter((f) => names.delete(f.name)),
        ...[...names].map((name) => ({ name, showInList: true })),
      ]
      const stamp = this.now()
      for (const [n, { name, showInList }] of wanted.entries()) {
        const used = normalizeOptions(fresh.flatMap((r) => r.fields[name] ?? []))
        if (!used.length) continue
        const old = [...this.fieldFiles.values()].find(
          (f) => fold(f.name) === fold(cleanName(name)),
        )
        const known = new Set(old?.options.map(fold))
        const added = used
          .filter((o) => !known.has(fold(o)))
          .toSorted((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        // A millisecond apart, so fields keep the order of the file's columns.
        const at = new Date(stamp.getTime() + n).toISOString()
        const field: FieldDef = old
          ? { ...old, options: [...old.options, ...added], updatedAt: at }
          : {
              v: 1,
              id: this.newId(),
              name: this.checkFieldName(name),
              options: added,
              showInList,
              createdAt: at,
              updatedAt: at,
            }
        if (!old || added.length) await this.writeField(field)
        ids.set(name, field.id)
      }

      const BATCH = 25
      for (let i = 0; i < fresh.length; i += BATCH) {
        const people: Person[] = []
        const items: Item[] = []
        for (const r of fresh.slice(i, i + BATCH)) {
          const { credits, newPeople } = this.creditNames(r.credits)
          for (const p of newPeople) this.putPerson(p)
          people.push(...newPeople)
          const fields = Object.fromEntries(
            Object.entries(r.fields).flatMap(([name, v]) => {
              const id = ids.get(name)
              return id ? [[id, v]] : []
            }),
          )
          items.push({
            ...this.newItem({
              type: r.type,
              title: cleanName(r.title),
              year: r.year,
              coverUrl: r.coverUrl?.trim() || undefined,
              externalIds: r.externalIds ?? {},
              credits,
            }),
            status: r.status,
            rating: r.rating,
            review: r.review?.trim() || undefined,
            pages: r.pages,
            series: r.series,
            reads: r.reads?.length
              ? r.reads.map((dates) => ({ id: this.newId(), ...dates }))
              : undefined,
            ownership: r.ownership,
            best: r.best || undefined,
            link: r.link?.trim() || undefined,
            notes: r.notes?.trim() || undefined,
            tags: normalizeTags(r.tags),
            fields: await this.settleFields(fields),
            ...(r.addedAt ? { createdAt: r.addedAt } : {}),
          })
        }
        await Promise.all(people.map((p) => this.fs.write(personPath(p.id), toFileText(p))))
        await Promise.all(items.map((item) => this.writeItem(item)))
        onProgress(Math.min(i + BATCH, fresh.length))
      }
      const filled = [...fills.values()]
      for (let i = 0; i < filled.length; i += BATCH) {
        await Promise.all(filled.slice(i, i + BATCH).map((item) => this.writeItem(item)))
        onProgress(fresh.length + Math.min(i + BATCH, filled.length))
      }
      this.changed()
      return { added: fresh.length, filled: filled.map((i) => i.title), skipped }
    })
  }

  /** The item with whatever it lacks taken from the row; null if there was nothing. */
  private fillBlanks(item: Item, r: ImportRecord): Item | null {
    const next: Item = {
      ...item,
      link: item.link ?? (r.link?.trim() || undefined),
      coverUrl: item.coverUrl ?? (r.coverUrl?.trim() || undefined),
      externalIds: {
        ...item.externalIds,
        ...Object.fromEntries(
          Object.entries(r.externalIds ?? {}).filter(
            ([source]) => !item.externalIds[source as keyof ExternalIds],
          ),
        ),
      },
      status: item.status === 'none' ? r.status : item.status,
      rating: item.rating ?? r.rating,
      best: item.best ?? (r.best || undefined),
      review: item.review ?? (r.review?.trim() || undefined),
      pages: item.pages ?? r.pages,
      series: item.series ?? r.series,
      reads:
        item.reads ??
        (r.reads?.length ? r.reads.map((dates) => ({ id: this.newId(), ...dates })) : undefined),
    }
    if (JSON.stringify(next) === JSON.stringify(item)) {
      return null
    }
    return { ...next, updatedAt: this.now().toISOString() }
  }

  /**
   * Adds something no source has. A creator whose name matches someone already in the library
   * (ignoring case) is linked to that person rather than added again.
   */
  addManual(input: ManualItem): Promise<string> {
    return this.serial(async () => {
      const title = input.title.trim()
      if (!title) throw new ValidationError('A title is needed.')
      checkYear(input.year)
      const coverUrl = input.coverUrl?.trim() || undefined
      checkUrl(coverUrl)

      const role = CREATOR_ROLE[input.type]
      const { credits, newPeople } = this.creditNames(input.people.map((name) => ({ name, role })))
      const item = this.newItem({
        type: input.type,
        title,
        year: input.year,
        coverUrl,
        externalIds: {},
        credits,
      })
      await this.writeNew(item, newPeople)
      return item.id
    })
  }

  /**
   * Changes an item and rewrites its file. Hand edits to title, year or cover are recorded in
   * `editedFields`, so a later refresh from the source leaves them alone.
   */
  update(id: string, patch: ItemPatch): Promise<Item> {
    return this.serial(async () => {
      const old = this.itemFiles.get(id)
      if (!old) throw new Error('That item is no longer in the library.')
      const next = await this.applyPatch(old, patch)
      this.changed()
      return next
    })
  }

  /** Makes the same change to many items. */
  updateMany(ids: Iterable<string>, patch: ItemPatch): Promise<void> {
    return this.serial(async () => {
      try {
        for (const id of new Set(ids)) {
          const item = this.itemFiles.get(id)
          if (item) await this.applyPatch(item, patch)
        }
      } finally {
        // Even if one write fails, show the ones that didn't.
        this.changed()
      }
    })
  }

  /** Puts items in a category, or takes them out. Items already as asked are left alone. */
  setCategory(ids: Iterable<string>, category: CategoryRef, on: boolean): Promise<void> {
    return this.serial(async () => {
      const { fieldId } = category
      const typed = normalizeOptions([category.name])[0]
      if (!typed) throw new ValidationError('A category needs a name.')
      if (!fieldId && typed.length > MAX_TAG_LENGTH)
        throw new ValidationError(`A category’s name can be up to ${MAX_TAG_LENGTH} letters.`)
      // Keep the spelling already in use, so "poetry" doesn't sit beside "Poetry".
      const name = this.tags().find((t) => !fieldId && fold(t.name) === fold(typed))?.name ?? typed
      try {
        for (const id of new Set(ids)) {
          const item = this.itemFiles.get(id)
          if (!item || inCategory(item, { fieldId, name }) === on) continue
          const old = (fieldId ? item.fields?.[fieldId] : item.tags) ?? []
          const next = on ? [...old, name] : old.filter((c) => fold(c) !== fold(name))
          await this.applyPatch(item, fieldId ? { fields: { [fieldId]: next } } : { tags: next })
        }
      } finally {
        this.changed()
      }
    })
  }

  /**
   * Renames a category, moves it to another group (or out of its group), or both, on every book,
   * reading and quote in it. It never joins another category: that couldn't be undone.
   */
  editCategory(from: CategoryRef, to: CategoryRef): Promise<CategoryRef> {
    return this.serial(async () => {
      const name = normalizeOptions([to.name])[0]
      if (!name) throw new ValidationError('A category needs a name.')
      if (!to.fieldId && name.length > MAX_TAG_LENGTH)
        throw new ValidationError(
          `Outside a group, a category’s name can be up to ${MAX_TAG_LENGTH} letters.`,
        )
      const target = to.fieldId ? this.fieldFiles.get(to.fieldId) : undefined
      if (to.fieldId && !target) throw new ValidationError('That group is no longer there.')
      const stays = from.fieldId === to.fieldId
      const is = (c: string) => fold(c) === fold(from.name)
      const taken = target?.options ?? this.tags().map((t) => t.name)
      if (taken.some((c) => fold(c) === fold(name) && !(stays && is(c))))
        throw new ValidationError(`There’s already a category called “${name}” there.`)

      const quoted = (q: Quote) =>
        from.fieldId !== undefined && (q.fields?.[from.fieldId]?.some(is) ?? false)
      const quotes = this.savedQuotes().filter(({ quote }) => quoted(quote))
      if (!to.fieldId && quotes.length)
        throw new ValidationError(
          `${quotes.length === 1 ? 'A quote is' : `${quotes.length} quotes are`} in this category, and quotes can only be in categories that belong to a group.`,
        )
      const readings = this.readings().filter(
        (r) => from.fieldId !== undefined && r.fields?.[from.fieldId]?.some(is),
      )
      if (!to.fieldId && readings.length)
        throw new ValidationError(
          'There are essays, poems or talks in this category, and those can only be in categories that belong to a group.',
        )

      const stamp = this.now().toISOString()
      /** The choices on a book or quote, with the old category out and the new one in. */
      const refile = (fields: FieldValues | undefined): FieldValues | undefined => {
        const next = { ...fields }
        if (from.fieldId) {
          next[from.fieldId] = (next[from.fieldId] ?? []).flatMap((c) =>
            !is(c) ? [c] : stays ? [name] : [],
          )
        }
        if (to.fieldId && !stays) next[to.fieldId] = [...(next[to.fieldId] ?? []), name]
        return mapFields(next, (_, values) => values)
      }
      try {
        // The new place first and the old one last, so stopping halfway loses nothing.
        if (target)
          await this.writeField({
            ...target,
            options: stays
              ? target.options.map((o) => (is(o) ? name : o))
              : [...target.options, name],
            updatedAt: stamp,
          })
        for (const item of this.itemFiles.values()) {
          const inside = inCategory(item, from)
          if (!inside && !item.quotes?.some(quoted)) continue
          const tags = from.fieldId
            ? item.tags
            : item.tags.flatMap((t) => (!is(t) ? [t] : to.fieldId ? [] : [name]))
          await this.writeItem({
            ...item,
            tags: inside && from.fieldId && !to.fieldId ? [...tags, name] : tags,
            fields: inside ? refile(item.fields) : item.fields,
            quotes: item.quotes?.map((q) =>
              quoted(q) ? { ...q, fields: refile(q.fields), updatedAt: stamp } : q,
            ),
            updatedAt: stamp,
          })
        }
        for (const reading of readings)
          await this.writeReading({ ...reading, fields: refile(reading.fields), updatedAt: stamp })
        for (const person of this.personFiles.values())
          if (person.quotes?.some(quoted))
            await this.writePerson({
              ...person,
              quotes: person.quotes.map((q) =>
                quoted(q) ? { ...q, fields: refile(q.fields), updatedAt: stamp } : q,
              ),
            })
        const source = from.fieldId && !stays ? this.fieldFiles.get(from.fieldId) : undefined
        if (source)
          await this.writeField({
            ...source,
            options: source.options.filter((o) => !is(o)),
            updatedAt: stamp,
          })
        if (!to.fieldId) this.index.respellTag(name)
        await this.moveDescription(from, { fieldId: to.fieldId, name })
        if (from.fieldId)
          await this.retopic(
            { group: from.fieldId, name: from.name },
            to.fieldId ? { group: to.fieldId, name } : undefined,
          )
      } finally {
        this.changed()
      }
      return { fieldId: to.fieldId, name }
    })
  }

  private async applyPatch(old: Item, patch: ItemPatch): Promise<Item> {
    const next: Item = { ...old }
    const edited = new Set<RefreshableField>(old.editedFields)

    if (patch.status !== undefined && patch.status !== old.status) {
      const today = localDay(this.now())
      const open = old.reads?.some((r) => !r.finished)
      next.status = patch.status
      if (patch.status === 'in-progress') {
        if (!open) next.reads = [...(old.reads ?? []), { id: this.newId(), started: today }]
        // Reading it again starts from the beginning. For a book in the reader that is dated, so
        // that the end it was last left at is known to be older (readerBridge.ts).
        if (old.status === 'done')
          next.progress = old.externalIds.urdr
            ? { percent: 0, updatedAt: this.now().toISOString() }
            : undefined
      }
      // With no read under way there's no telling when it was finished, so no date is made up.
      if (patch.status === 'done' && open) next.reads = this.closeRead(old.reads, today)
    }
    if (patch.review !== undefined) next.review = patch.review?.trim() ? patch.review : undefined
    if (patch.pages !== undefined) {
      checkPages(patch.pages)
      next.pages = patch.pages ?? undefined
    }
    if (patch.series !== undefined) {
      const name = cleanName(patch.series?.name ?? '')
      next.series = name
        ? { name, number: cleanName(patch.series?.number ?? '') || undefined }
        : undefined
    }
    if (patch.reads !== undefined) {
      checkReads(patch.reads)
      const kept = patch.reads.toSorted((a, b) => readOrder(a).localeCompare(readOrder(b)))
      next.reads = kept.length ? kept : undefined
    }
    if (patch.progress !== undefined) {
      const p = patch.progress
      if (p && !(p.percent >= 0 && p.percent <= 100))
        throw new ValidationError('Progress is between 0 and 100%.')
      next.progress = p
        ? { percent: Math.round(p.percent), page: p.page, updatedAt: this.now().toISOString() }
        : undefined
    }
    if (patch.rating !== undefined) {
      if (
        patch.rating !== null &&
        !(Number.isInteger(patch.rating) && patch.rating >= 1 && patch.rating <= 5)
      )
        throw new ValidationError('A rating is 1 to 5 stars.')
      next.rating = patch.rating ?? undefined
    }
    if (patch.notes !== undefined) next.notes = patch.notes?.trim() ? patch.notes : undefined
    if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags)
    if (patch.title !== undefined && patch.title.trim() !== old.title) {
      const title = patch.title.trim()
      if (!title) throw new ValidationError('A title is needed.')
      next.title = title
      edited.add('title')
    }
    if (patch.year !== undefined && (patch.year ?? undefined) !== old.year) {
      checkYear(patch.year)
      next.year = patch.year ?? undefined
      edited.add('year')
    }
    if (patch.coverUrl !== undefined && (patch.coverUrl?.trim() || undefined) !== old.coverUrl) {
      const url = patch.coverUrl?.trim() || undefined
      checkUrl(url)
      next.coverUrl = url
      edited.add('coverUrl')
    }
    if (patch.ownership !== undefined) next.ownership = patch.ownership ?? undefined
    if (patch.link !== undefined) {
      next.link = patch.link?.trim() || undefined
      checkUrl(next.link, 'The link')
    }
    let newPeople: Person[] = []
    if (patch.credits !== undefined) {
      const settled = this.creditNames(patch.credits)
      if (JSON.stringify(settled.credits) !== JSON.stringify(old.credits)) {
        next.credits = settled.credits
        newPeople = settled.newPeople
        edited.add('credits')
      }
    }
    // Last of the changes, since it can write a field's file: nothing after it is refused.
    if (patch.fields !== undefined)
      next.fields = await this.settleFields({ ...old.fields, ...patch.fields })
    if (patch.best !== undefined) {
      next.best = patch.best || undefined
      if (!patch.best)
        next.fields = mapFields(next.fields, (id, values) => (id === FLAGGED_GROUP ? [] : values))
    }
    next.editedFields = [...edited]
    next.updatedAt = this.now().toISOString()

    for (const p of newPeople) {
      await this.fs.write(personPath(p.id), toFileText(p))
      this.putPerson(p)
    }
    await this.writeItem(next)
    if (next.credits !== old.credits) await this.dropUncredited(old.credits)
    return next
  }

  /** Deletes an item's file, and the files of people no other item credits. */
  remove(id: string): Promise<void> {
    return this.serial(async () => {
      const item = this.itemFiles.get(id)
      if (!item) return
      await this.fs.remove(itemPath(id))
      this.itemFiles.delete(id)
      this.index.removeItem(id)
      await this.dropUncredited(item.credits)
      this.changed()
    })
  }

  /**
   * Deletes the files of any of these people whom no item credits now, unless the user has given
   * them something of their own: a like, categories, genres or quotes.
   */
  private async dropUncredited(credits: Item['credits']) {
    const stillCredited = new Set(
      [...this.itemFiles.values()].flatMap((i) => i.credits.map((c) => c.personId)),
    )
    for (const { personId } of credits) {
      const person = this.personFiles.get(personId)
      if (!person || stillCredited.has(personId)) continue
      if (person.best || person.categories || person.genres || person.quotes) continue
      await this.fs.remove(personPath(personId))
      this.personFiles.delete(personId)
      this.index.removePerson(personId)
    }
  }
}
