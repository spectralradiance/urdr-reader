import { readdir, readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { findByWords, type Schema, type Tool } from '@norn-apps/ai-core'
import type {
  FieldDef,
  Item,
  Person,
  Quote,
  Reading,
  ReadingList,
} from '../src/fylgja/model/types.ts'
import {
  FIELDS_DIR,
  ITEMS_DIR,
  LISTS_DIR,
  parseField,
  parseItem,
  parseList,
  parsePerson,
  parseReading,
  PEOPLE_DIR,
  READINGS_DIR,
} from '../src/fylgja/storage/files.ts'
import type { Folders } from './folders.ts'

const text = (description: string) => ({ type: 'string', description }) as const
const oneOf = (values: readonly string[], description?: string) =>
  ({ type: 'string', enum: values, description }) as const
const input = (properties: Schema['properties'], ...required: string[]): Schema => ({
  type: 'object',
  properties,
  required,
})
const json = (value: unknown) => JSON.stringify(value, null, 1)
const inShort = (s: string, most: number) => {
  const line = s.replace(/\s+/g, ' ').trim()
  return line.length > most ? `${line.slice(0, most - 1)}…` : line
}

const KINDS = { book: 'book', album: 'album', movie: 'film' } as const
const STATUSES = {
  none: 'not said',
  todo: 'to do',
  'in-progress': 'in progress',
  done: 'finished',
  stopped: 'stopped',
} as const
const named = <T extends string>(names: Record<T, string>, name: unknown) =>
  (Object.keys(names) as T[]).find((k) => names[k] === name)

/** Letters to a part, so that one doesn't take up all a model can hold. */
const PART = 12_000
const SAVED_TEXTS = ['.md', '.txt']

/** Urdr opens these pages; see shownPage.ts. */
const at = (path: string) => `norn://urdr/${path}`

interface Library {
  items: Item[]
  people: Person[]
  readings: Reading[]
  lists: ReadingList[]
  fields: FieldDef[]
}

/** A record another version wrote, or that's half synced, is passed over. */
async function recordsIn<T>(folder: string, parse: (text: string) => T): Promise<T[]> {
  const names = await readdir(folder).catch(() => [])
  const all = await Promise.all(
    names
      .filter((n) => n.endsWith('.json'))
      .map(async (name) => {
        try {
          return [parse(await readFile(join(folder, name), 'utf8'))]
        } catch {
          return []
        }
      }),
  )
  return all.flat()
}

async function readLibrary(folder: string): Promise<Library> {
  const [items, people, readings, lists, fields] = await Promise.all([
    recordsIn(join(folder, ITEMS_DIR), parseItem),
    recordsIn(join(folder, PEOPLE_DIR), parsePerson),
    recordsIn(join(folder, READINGS_DIR), parseReading),
    recordsIn(join(folder, LISTS_DIR), parseList),
    recordsIn(join(folder, FIELDS_DIR), parseField),
  ])
  return { items, people, readings, lists, fields }
}

/** The one that's meant, by its id or its title. */
function find<T extends { id: string; title: string }>(what: string, all: T[], wanted: unknown): T {
  const title = String(wanted).trim().toLowerCase()
  const found = all.find((r) => r.id === wanted)
  if (found) return found
  const same = all.filter((r) => r.title.toLowerCase() === title)
  const near = same.length ? same : all.filter((r) => r.title.toLowerCase().includes(title))
  if (title && near.length === 1) return near[0]
  throw new Error(
    title && near.length
      ? `There are ${near.length} with “${wanted}” in the title. Use an id: ${near
          .slice(0, 10)
          .map((r) => `${r.id} (${r.title})`)
          .join(', ')}.`
      : `There’s no ${what} “${wanted}” in Urdr. Look for it with search first.`,
  )
}

/** What an assistant can look up in Urdr. Nothing here changes anything. */
export function urdrTools(folders: Pick<Folders, 'library' | 'resources'>): Tool[] {
  const open = async () => {
    const library = await readLibrary(folders.library)
    const people = new Map(library.people.map((p) => [p.id, p.name]))
    const groups = new Map(library.fields.map((f) => [f.id, f.name]))
    const by = (item: Item) =>
      item.credits
        .filter((c) => c.role !== 'contributor')
        .flatMap((c) => people.get(c.personId) ?? [])
        .join(', ') || undefined
    /** Under the names of the user's own groups, such as Topic: Rivers. */
    const categories = (of: { fields?: Record<string, string[]> }) => {
      const all = Object.entries(of.fields ?? {}).filter(([, names]) => names.length)
      return all.length
        ? Object.fromEntries(all.map(([id, names]) => [groups.get(id) ?? 'Other', names]))
        : undefined
    }
    const brief = (item: Item) => ({
      id: item.id,
      link: at(`item/${item.id}`),
      kind: KINDS[item.type],
      title: item.title,
      by: by(item),
      year: item.year,
      status: STATUSES[item.status],
      rating: item.rating,
    })
    const quotes = [
      ...library.items.flatMap((item) =>
        (item.quotes ?? []).map((quote) => ({ quote, from: item.title, by: by(item) })),
      ),
      ...library.people.flatMap((person) =>
        (person.quotes ?? []).map((quote) => ({ quote, from: undefined, by: person.name })),
      ),
    ]
    return { ...library, by, categories, brief, quotes }
  }
  const aQuote = ({ quote, from, by }: { quote: Quote; from?: string; by?: string }) => ({
    link: at(`quotes/${quote.id}`),
    quote: inShort(quote.text, 600),
    from,
    by,
    where: quote.location,
    usersNote: quote.note,
  })

  return [
    {
      name: 'search',
      description:
        'Finds books, albums, films, essays, poems, quotes and reading lists with these words in them, or in the user’s notes and reviews of them.',
      input: input({ words: text('One or a few words') }, 'words'),
      run: async ({ words }) => {
        const { items, readings, lists, quotes, by, brief, categories } = await open()
        const wanted = String(words)
        const tagged = (of: Parameters<typeof categories>[0]) =>
          Object.values(categories(of) ?? {})
            .flat()
            .join(', ')
        const works = findByWords(
          items,
          (i) => [i.title, i.review, i.notes, by(i), tagged(i), i.tags.join(', ')],
          wanted,
        )
        const said = findByWords(quotes, (q) => [q.quote.text, q.quote.note, q.from, q.by], wanted)
        const shorter = findByWords(
          readings,
          (r) => [r.title, r.about, r.by, r.kind, tagged(r)],
          wanted,
        )
        const listed = findByWords(
          lists,
          (l) => [l.title, l.about, ...l.entries.map((e) => `${e.title} ${e.note ?? ''}`)],
          wanted,
        )
        return {
          summary: `Looked in Urdr for “${wanted}”`,
          content: json({
            found: {
              works: works.length,
              quotes: said.length,
              essaysAndPoems: shorter.length,
              readingLists: listed.length,
            },
            works: works
              .slice(0, 12)
              .map(({ thing, excerpt }) => ({ ...brief(thing), around: excerpt })),
            quotes: said.slice(0, 8).map(({ thing }) => aQuote(thing)),
            essaysAndPoems: shorter.slice(0, 8).map(({ thing: r, excerpt }) => ({
              id: r.id,
              link: at(`reading/${r.id}`),
              kind: r.kind,
              title: r.title,
              by: r.by,
              around: excerpt,
            })),
            readingLists: listed.slice(0, 5).map(({ thing: l, excerpt }) => ({
              link: at(`lists?list=${l.id}`),
              title: l.title,
              around: excerpt,
            })),
          }),
        }
      },
    },
    {
      name: 'list_works',
      description:
        'Lists the user’s books, albums and films, the latest used first: what they’re reading, have finished or mean to.',
      input: input({
        kind: oneOf(Object.values(KINDS)),
        status: oneOf(Object.values(STATUSES)),
        finished_in: text('A year, or YYYY-MM, they finished reading it in'),
        category: text('One of the user’s own categories'),
        limit: { type: 'integer', minimum: 1, maximum: 100, description: '30 unless given' },
      }),
      run: async ({ kind, status, finished_in: when, category, limit = 30 }) => {
        const { items, brief, categories } = await open()
        const finished = (i: Item) => (i.reads ?? []).flatMap((r) => r.finished ?? []).toSorted()
        const found = items
          .filter(
            (i) =>
              (kind === undefined || i.type === named(KINDS, kind)) &&
              (status === undefined || i.status === named(STATUSES, status)) &&
              (when === undefined || finished(i).some((d) => d.startsWith(String(when)))) &&
              (category === undefined ||
                [...Object.values(categories(i) ?? {}).flat(), ...i.tags].some(
                  (c) => c.toLowerCase() === String(category).trim().toLowerCase(),
                )),
          )
          .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        return {
          summary: 'Looked through the library in Urdr',
          content: json({
            found: found.length,
            works: found.slice(0, limit as number).map((i) => ({
              ...brief(i),
              finished: finished(i).at(-1),
              percentRead: i.status === 'in-progress' ? i.progress?.percent : undefined,
            })),
          }),
        }
      },
    },
    {
      name: 'read_work',
      description:
        'All the user has on a book, album or film: their notes, review, quotes, categories and when they read it. Not the book’s own text.',
      input: input({ work: text('Its id, or its title') }, 'work'),
      run: async ({ work }) => {
        const { items, brief, by, categories } = await open()
        const item = find('book, album or film', items, work)
        const quotes = item.quotes ?? []
        return {
          summary: `Read about “${item.title}”`,
          content: json({
            ...brief(item),
            categories: categories(item),
            tags: item.tags.length ? item.tags : undefined,
            series: item.series,
            pages: item.pages,
            timesRead: item.reads?.map(({ started, finished }) => ({ started, finished })),
            percentRead: item.progress?.percent,
            usersReview: item.review,
            usersNotes: item.notes,
            quotes: quotes.slice(0, 40).map((quote) => {
              const { from: _, by: __, ...rest } = aQuote({ quote, from: item.title, by: by(item) })
              return rest
            }),
            moreQuotes: quotes.length > 40 ? quotes.length - 40 : undefined,
          }),
        }
      },
    },
    {
      name: 'reading_lists',
      description: 'The user’s reading lists, or everything in one of them.',
      input: input({ list: text('A list’s title, for what’s in it') }),
      run: async ({ list }) => {
        const { lists } = await open()
        if (list === undefined)
          return {
            summary: 'Looked at the reading lists',
            content: json(
              lists.map((l) => ({
                link: at(`lists?list=${l.id}`),
                title: l.title,
                about: l.about,
                articleStage: l.stage,
                works: l.entries.length,
              })),
            ),
          }
        const l = find('reading list', lists, list)
        const entries = (section?: string) =>
          l.entries
            .filter((e) => e.section === section)
            .map((e) => ({
              title: e.title,
              by: e.by,
              note: e.note,
              done: e.done,
              link: e.itemId
                ? at(`item/${e.itemId}`)
                : e.readingId
                  ? at(`reading/${e.readingId}`)
                  : undefined,
            }))
        return {
          summary: `Read the list “${l.title}”`,
          content: json({
            link: at(`lists?list=${l.id}`),
            title: l.title,
            about: l.about,
            entries: entries(),
            sections: l.sections.map((s) => ({
              name: s.name,
              about: s.about,
              entries: entries(s.id),
            })),
          }),
        }
      },
    },
    {
      name: 'read_saved_text',
      description:
        'An essay, poem or article the user saved a copy of, a part at a time. It was written by others.',
      input: input(
        {
          reading: text('Its id, or its title'),
          part: { type: 'integer', minimum: 1, description: '1 unless given' },
        },
        'reading',
      ),
      run: async ({ reading, part = 1 }) => {
        const r = find('essay, poem or article', (await open()).readings, reading)
        const about = {
          link: at(`reading/${r.id}`),
          title: r.title,
          by: r.by,
          kind: r.kind,
          about: r.about,
        }
        const isText = r.file && SAVED_TEXTS.includes(extname(r.file).toLowerCase())
        // A synced library could name any file there is.
        if (!isText || /[\\/:]/.test(r.file!))
          return {
            summary: `Read about “${r.title}”`,
            content: json({ ...about, text: 'There’s no saved text of it that can be read here.' }),
          }
        const whole = await readFile(join(folders.resources, r.file!), 'utf8').catch(() => {
          throw new Error(`The saved copy of “${r.title}” isn’t on this computer.`)
        })
        const parts = Math.max(1, Math.ceil(whole.length / PART))
        if ((part as number) > parts) throw new Error(`It has only ${parts} parts.`)
        const from = ((part as number) - 1) * PART
        return {
          summary: `Read “${r.title}”`,
          content: json({ ...about, part, parts, text: whole.slice(from, from + PART) }),
        }
      },
    },
  ]
}
