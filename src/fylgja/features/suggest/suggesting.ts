import { useSyncExternalStore } from 'react'
import { ask, keep } from '../../../ai/client.ts'
import { Job } from '../../../ai/job.ts'
import type { Work } from '../../../ai/match.ts'
import type { Aim } from '../../../ai/suggest.ts'
import { inCategory, type Library } from '../../library/library.ts'
import { openLibrary } from '../../sources/openLibrary.ts'
import { examplesIn, spread } from '../sort/sorting.ts'
import { everything, peopleIn } from '../topics/topics.ts'

/** As many at once as a small model looks through well, marks well, and says something of. */
const LOOK = 40
const MARK = 20
const SAY = 10
/** How many of the best get a reason. */
export const BEST = 20
/** Below this, a work only touches on it. */
const ENOUGH = 6
const HAS = 12
/** As many of what's there as are looked up, to find others like them. */
const SEEDS = 12
const HEADINGS = 80
/** More would take a model a minute longer, and they're the least wanted. */
const MOST_NEW = 260

/** What suggestions are for: a reading list, a section of one, or a category. */
export interface Target {
  list?: string
  section?: string
  /** A category's group; empty for a loose category. */
  group?: string
  category?: string
}
export type Source = 'library' | 'new'

export interface Suggested extends Work {
  /** An item's, a reading's or Open Library's. */
  id: string
  from: 'item' | 'reading' | 'new'
  kind?: string
  coverUrl?: string
  mark: number
  why?: string
  added?: true
}

interface Suggesting {
  doing?: 'subjects' | 'looking' | 'marking' | 'saying'
  error?: string
  /** What it's for, as `targetKey`. */
  target: string
  source: Source
  model: string
  done: number
  total: number
  /** Where new books were looked for. */
  subjects: string[]
  /** The best first. */
  found: Suggested[]
  finished: boolean
}

export const targetKey = (t: Target) => new URLSearchParams({ ...t }).toString()
export const suggestUrl = (t: Target) => `/suggest?${targetKey(t)}`

/** What a model is told of the target; undefined when it's no longer there. */
export function aimOf(library: Library, target: Target): Aim | undefined {
  if (target.category !== undefined) {
    const category = { fieldId: target.group || undefined, name: target.category }
    const has = examplesIn(library, category)
    return { name: category.name, about: library.descriptionOf(category) || undefined, has }
  }
  const list = library.lists().find((l) => l.id === target.list)
  if (!list) return undefined
  const titles = (entries: typeof list.entries) => entries.slice(0, HAS).map((e) => e.title)
  const section = list.sections.find((s) => s.id === target.section)
  if (!section) return { name: list.title, about: list.about, has: titles(list.entries) }
  return {
    name: `${section.name}, a part of “${list.title}”`,
    about: section.about ?? list.about,
    has: titles(list.entries.filter((e) => e.section === section.id)),
  }
}

/** A title's words, without its subtitle or the article in front, to tell the same book by. */
export const plainTitle = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[:(]/)[0]
    .replace(/^(the|an?) /, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Books and readings that aren't on the list yet. */
function candidates(library: Library, { list }: Target): Suggested[] {
  const entries = library.lists().find((l) => l.id === list)?.entries ?? []
  const on = new Set(entries.flatMap((e) => [e.itemId, e.readingId]))
  return everything(library)
    .filter((r) => r.kind !== 'Album' && !on.has(r.id))
    .map((r) => ({
      id: r.id,
      from: r.ofLibrary ? 'item' : 'reading',
      kind: r.kind,
      title: r.title,
      by: r.by,
      about: r.about,
      mark: 0,
    }))
}

/** What's there already, to find more like it by. */
export function seedsOf(library: Library, target: Target): { title: string; by: string }[] {
  if (target.category !== undefined) {
    const category = { fieldId: target.group || undefined, name: target.category }
    const all = library.allItems().filter((i) => i.type === 'book' && inCategory(i, category))
    return spread(all, SEEDS).map((i) => ({
      title: i.title,
      by: library.creditsOf(i)[0]?.person.name ?? '',
    }))
  }
  const list = library.lists().find((l) => l.id === target.list)
  const entries = list?.entries ?? []
  const inSection = entries.filter((e) => e.section === target.section)
  const near = target.section && inSection.length ? inSection : entries
  return spread(near, SEEDS).map(({ title, by = '' }) => ({ title, by: peopleIn(by)[0] ?? '' }))
}

/** What came of those that worked. When none did, that's the problem to tell of. */
async function those<T>(asked: Promise<T[]>[], signal: AbortSignal): Promise<T[]> {
  const all = await Promise.allSettled(asked)
  signal.throwIfAborted()
  const failed = all.find((a) => a.status === 'rejected')
  if (failed && all.every((a) => a.status === 'rejected')) throw failed.reason
  return all.flatMap((a) => (a.status === 'fulfilled' ? a.value : []))
}

/** The subjects most of these books are under, as Open Library has them. */
async function headingsOf(seeds: { title: string; by: string }[], signal: AbortSignal) {
  const counts = new Map<string, number>()
  const all = await those(
    seeds.map(({ title, by }) => openLibrary.subjectsOf(title.split(':')[0], by, signal)),
    signal,
  )
  for (const s of all)
    if (!/\d|bestseller/i.test(s) && s.split(' ').length < 5)
      counts.set(s, (counts.get(s) ?? 0) + 1)
  return [...counts]
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, HEADINGS)
    .map(([s]) => s)
}

/** Books at Open Library that aren't in Urdr: others by the same people, then on the subjects. */
async function newBooks(
  library: Library,
  people: string[],
  subjects: string[],
  signal: AbortSignal,
) {
  const books = await those(
    [
      ...people.map((p) => openLibrary.byAuthor(p, signal)),
      ...subjects.map((s) => openLibrary.underSubject(s, signal)),
    ],
    signal,
  )
  const seen = new Set(everything(library).map((r) => plainTitle(r.title)))
  const found: Suggested[] = []
  for (const book of books) {
    const title = plainTitle(book.title)
    if (!title || seen.has(title) || library.findItem(openLibrary.idsFor(book.sourceId))) continue
    seen.add(title)
    found.push({
      id: book.sourceId,
      from: 'new',
      title: book.title,
      by: book.byline,
      year: book.year,
      coverUrl: book.coverUrl,
      about: book.subjects.slice(0, 6).join(', ') || undefined,
      mark: 0,
    })
  }
  return found.slice(0, MOST_NEW)
}

const told = ({ title, by, year, about }: Suggested): Work => ({ title, by, year, about })

class Suggester extends Job<Suggesting> {
  constructor() {
    super({
      target: '',
      source: 'library',
      model: '',
      done: 0,
      total: 0,
      subjects: [],
      found: [],
      finished: false,
    })
  }

  /** Asks about some at a time, and shows how far it is. */
  private async each<T>(
    doing: Suggesting['doing'],
    path: string,
    all: Suggested[],
    size: number,
    { aim, signal }: { aim: Aim; signal: AbortSignal },
    take: (answers: T[], some: Suggested[]) => void,
  ) {
    this.set({ doing, done: 0, total: all.length })
    for (let at = 0; at < all.length; at += size) {
      const some = all.slice(at, at + size)
      const asked = { model: this.state.model, aim, works: some.map(told) }
      const answers = await ask<T[]>(path, asked, signal)
      signal.throwIfAborted()
      take(answers, some)
      this.set({ done: Math.min(at + size, all.length) })
    }
  }

  suggest(library: Library, target: Target, source: Source, model: string) {
    const aim = aimOf(library, target)
    if (!aim) return
    const begin = { target: targetKey(target), source, model }
    return this.run({ ...begin, doing: 'looking' }, async (signal) => {
      const how = { aim, signal }
      let pool: Suggested[] = []
      if (source === 'new') {
        this.set({ doing: 'subjects' })
        const seeds = seedsOf(library, target)
        const [named, headings] = await Promise.all([
          ask<string[]>('/ai/subjects', { model, aim }, signal),
          headingsOf(seeds, signal),
        ])
        const chosen = headings.length
          ? await ask<string[]>('/ai/headings', { model, aim, headings }, signal)
          : []
        // The same one may be written with a capital or without.
        const subjects = [
          ...new Map([...named, ...chosen].map((s) => [s.toLowerCase(), s])).values(),
        ]
        this.set({ subjects })
        const people = [...new Set(seeds.map((s) => s.by).filter((by) => by.includes(' ')))]
        pool = await newBooks(library, people, subjects, signal)
      } else {
        await this.each<number>(
          'looking',
          '/ai/pick',
          candidates(library, target),
          LOOK,
          how,
          (p, some) => pool.push(...p.map((n) => some[n])),
        )
      }
      const marked: Suggested[] = []
      await this.each<number>('marking', '/ai/mark', pool, MARK, how, (marks, some) =>
        marked.push(...some.map((s, i) => ({ ...s, mark: marks[i] }))),
      )
      const found = marked.filter((s) => s.mark >= ENOUGH).toSorted((a, b) => b.mark - a.mark)
      // Worth looking at already, while the reasons are written.
      this.set({ found, finished: true })
      await this.each<string | null>(
        'saying',
        '/ai/why',
        found.slice(0, BEST),
        SAY,
        how,
        (whys, some) =>
          this.change(
            some.map((s) => s.id),
            (_, i) => ({ why: whys[i] ?? undefined }),
          ),
      )
    })
  }

  private change(ids: string[], patch: (s: Suggested, at: number) => Partial<Suggested>) {
    this.set({
      found: this.state.found.map((s) => {
        const at = ids.indexOf(s.id)
        return at < 0 ? s : { ...s, ...patch(s, at) }
      }),
    })
  }

  /** Puts one where it was suggested for, and a new book in the catalog first. */
  async add(library: Library, target: Target, s: Suggested) {
    let id = s.id
    if (s.from === 'new') {
      const details = await openLibrary.getDetails(s.id)
      id = (await library.save({ ...details, title: s.title })).id
    }
    if (target.list)
      await library.saveList(target.list, (l) => ({
        entries: [
          ...l.entries,
          {
            id: '',
            section: target.section,
            title: s.title,
            by: s.by,
            [s.from === 'reading' ? 'readingId' : 'itemId']: id,
          },
        ],
      }))
    else if (target.category)
      await library.setCategory(
        [id],
        { fieldId: target.group || undefined, name: target.category },
        true,
      )
    this.change([s.id], () => ({ added: true }))
    const where = target.list
      ? library.lists().find((l) => l.id === target.list)?.title
      : target.category
    await keep({
      did: 'suggest something to read',
      summary: `Added “${s.title}” to “${where}”`,
      model: this.state.model,
    })
  }
}

export const suggester = new Suggester()
export const useSuggesting = () => useSyncExternalStore(suggester.subscribe, suggester.now)
