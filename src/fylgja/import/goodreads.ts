import type { ImportRecord } from '../library/library.ts'
import type { Item, Person, Role, Series, Status } from '../model/types.ts'
import type { Table } from './csv.ts'

/**
 * Goodreads has no public API any more, but it lets everyone export their shelves as a CSV file
 * (My Books → Import and export). This reads that file, and writes one like it.
 */
export const isGoodreads = ({ headings }: Table) =>
  ['Book Id', 'Exclusive Shelf', 'My Rating'].every((h) => headings.includes(h))

const STATUS: Record<string, Status> = {
  read: 'done',
  'currently-reading': 'in-progress',
  'to-read': 'todo',
}
const STOPPED = /^(dnf|did-?not-?finish(ed)?|abandoned|gave-?up|unfinished)$/i

/** "2024/03/09" → "2024-03-09". */
function day(cell: string): string | undefined {
  const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(cell)
  return m ? `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}` : undefined
}

/** "The Two Towers (The Lord of the Rings, #2)" → the title and its series. */
export function splitSeries(title: string): { title: string; series?: Series } {
  const m = /^(.*\S)\s*\(([^()]+?),?\s+#([\d.\-–]+)(?:;[^()]*)?\)$/.exec(title)
  return m ? { title: m[1]!, series: { name: m[2]!, number: m[3]! } } : { title }
}

/** Goodreads writes ISBNs as `="0143106325"` so spreadsheets keep the zeros. */
const isbn = (cell: string) => cell.replace(/[^\dXx]/g, '').toUpperCase() || undefined

/** Reviews come with a little HTML. */
const plain = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim()

const whole = (cell: string) => (/^\d+$/.test(cell) && Number(cell) > 0 ? Number(cell) : undefined)
/** "to-read-soon" → "to read soon": shelf names can't have spaces there. */
const shelfName = (shelf: string) => shelf.replace(/-/g, ' ')

export function goodreadsRecords({ headings, rows }: Table): {
  records: ImportRecord[]
  untitled: number
} {
  const records: ImportRecord[] = []
  let untitled = 0
  for (const row of rows) {
    const get = (heading: string) => (row[headings.indexOf(heading)] ?? '').trim()
    const { title, series } = splitSeries(get('Title'))
    if (!title) {
      untitled++
      continue
    }
    const shelf = get('Exclusive Shelf')
    const status = STATUS[shelf] ?? (STOPPED.test(shelf) ? 'stopped' : 'none')
    const tags = get('Bookshelves')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !(s in STATUS) && !STOPPED.test(s))
    if (shelf && status === 'none' && !tags.includes(shelf)) tags.push(shelf)

    const names = [get('Author'), ...get('Additional Authors').split(',')]
      .map((n) => n.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
    const number = isbn(get('ISBN13')) ?? isbn(get('ISBN'))
    const id = get('Book Id')
    const rating = whole(get('My Rating'))
    const finished = day(get('Date Read'))
    const added = day(get('Date Added'))
    records.push({
      type: 'book',
      title,
      series,
      credits: names.map((name, i) => ({
        name,
        // Goodreads doesn't say what the others did: translator, editor, narrator…
        role: (i === 0 ? 'author' : 'contributor') satisfies Role,
      })),
      year: whole(get('Original Publication Year')) ?? whole(get('Year Published')),
      status,
      rating: rating && rating <= 5 ? rating : undefined,
      review: plain(get('My Review')) || undefined,
      notes: plain(get('Private Notes')) || undefined,
      pages: whole(get('Number of Pages')),
      reads: finished ? [{ finished }] : undefined,
      ownership: whole(get('Owned Copies')) ? 'owned' : undefined,
      link: /^\d+$/.test(id) ? `https://www.goodreads.com/book/show/${id}` : undefined,
      coverUrl: number
        ? `https://covers.openlibrary.org/b/isbn/${number}-M.jpg?default=false`
        : undefined,
      externalIds: { ...(id && { goodreads: id }), ...(number && { isbn: number }) },
      tags: tags.map(shelfName),
      addedAt: added && `${added}T12:00:00.000Z`,
      fields: {},
    })
  }
  return { records, untitled }
}

const HEADINGS = [
  'Title',
  'Author',
  'Additional Authors',
  'ISBN13',
  'My Rating',
  'Number of Pages',
  'Original Publication Year',
  'Date Read',
  'Date Added',
  'Bookshelves',
  'Exclusive Shelf',
  'My Review',
  'Private Notes',
  'Owned Copies',
]
const SHELF: Record<Status, string> = {
  done: 'read',
  'in-progress': 'currently-reading',
  todo: 'to-read',
  stopped: 'did-not-finish',
  none: '',
}

// A cell starting with =, +, - or @ would run as a formula in a spreadsheet.
const cell = (value: string | number | undefined) => {
  const text = String(value ?? '')
  const safe = /^[=+\-@\t]/.test(text) ? `'${text}` : text
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** The library's books in Goodreads' columns, which Goodreads, StoryGraph and others can read. */
export function toGoodreadsCsv(
  items: Item[],
  creditsOf: (item: Item) => { person: Person; role: Role }[],
): string {
  const lines = items
    .filter((i) => i.type === 'book')
    .map((i) => {
      const names = creditsOf(i).map((c) => c.person.name)
      const finished = i.reads?.flatMap((r) => r.finished ?? []).at(-1)
      const series = i.series
        ? ` (${i.series.name}${i.series.number ? `, #${i.series.number}` : ''})`
        : ''
      return [
        i.title + series,
        names[0],
        names.slice(1).join(', '),
        i.externalIds.isbn,
        i.rating ?? 0,
        i.pages,
        i.year,
        finished?.replaceAll('-', '/'),
        i.createdAt.slice(0, 10).replaceAll('-', '/'),
        i.tags.map((t) => t.toLowerCase().replace(/[\s,]+/g, '-')).join(', '),
        SHELF[i.status],
        i.review,
        i.notes,
        i.ownership === 'owned' ? 1 : 0,
      ]
    })
  return [HEADINGS, ...lines].map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n'
}
