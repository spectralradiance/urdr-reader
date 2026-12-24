import { STATUSES, type MediaType, type Ownership, type Role, type Status } from '../model/types.ts'
import type { ImportRecord, NamedCredit } from '../library/library.ts'

/**
 * Reading a list of books from a CSV file. Each column is matched to a part of the library by
 * its heading; a heading it doesn't know becomes one of the user's own multiselect fields
 * if its values are short enough to be options, and otherwise goes into the notes.
 */
export const TARGETS = [
  'title',
  'credits',
  'year',
  'status',
  'ownership',
  'best',
  'link',
  'cover',
  'tags',
  'notes',
  'field',
  'skip',
] as const
export type Target = (typeof TARGETS)[number]

export interface Column {
  heading: string
  target: Target
  /** For `field` columns: show the values in the library list. */
  showInList: boolean
  samples: string[]
}

export interface Table {
  headings: string[]
  rows: string[][]
}

/** Splits CSV text into cells: quoted cells may hold commas, line breaks and doubled quotes. */
export function parseCsv(text: string): Table {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  const endRow = () => {
    row.push(cell)
    cell = ''
    if (row.some((c) => c.trim() !== '')) rows.push(row)
    row = []
  }
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (src[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (c === '"' && cell === '') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      endRow()
    } else cell += c
  }
  if (quoted) throw new Error('A quotation mark in this file is never closed.')
  if (cell !== '' || row.length) endRow()
  const [headings = [], ...body] = rows
  return { headings: headings.map((h) => h.trim()), rows: body }
}

const HEADINGS: [RegExp, Target][] = [
  [/^title$/i, 'title'],
  [/^(authors?|creators?|artists?|directors?|by)$/i, 'credits'],
  [/^(year|published|publish(ed)? date|publication (year|date)|date)$/i, 'year'],
  [/^(status|read status|read|reading status)$/i, 'status'],
  [/^(owned|own|ownership|ownership status|have it\??)$/i, 'ownership'],
  [/^(best|best books?|favou?rites?|flag(ged)?)$/i, 'best'],
  [/^(link|url|web ?site|address)$/i, 'link'],
  [/^(cover|cover ?url|cover image( address)?|image)$/i, 'cover'],
  [/^(tags?|genres?|category|categories|subjects?)$/i, 'tags'],
  [/^(notes?|description|comments?|review)$/i, 'notes'],
]

const MAX_FIELD_OPTIONS = 80
const MAX_OPTION = 80

const list = (cell: string) =>
  cell
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)

/** A first guess at what each column is, for the user to correct. */
export function guessColumns({ headings, rows }: Table): Column[] {
  const taken = new Set<Target>()
  let firstField = true
  return headings.map((heading, i) => {
    const cells = rows.map((r) => (r[i] ?? '').trim()).filter(Boolean)
    const samples = [...new Set(cells)].slice(0, 3)
    let target = HEADINGS.find(([re]) => re.test(heading))?.[1]
    // Two columns can both be notes or tags, but only one can be the title.
    if (target && target !== 'notes' && target !== 'tags' && taken.has(target)) target = undefined
    if (!target) {
      const options = new Set(cells.flatMap(list))
      const short = [...options].every((o) => o.length <= MAX_OPTION)
      target = !cells.length
        ? 'skip'
        : short && options.size <= MAX_FIELD_OPTIONS
          ? 'field'
          : 'notes'
    }
    taken.add(target)
    const showInList = target === 'field' && firstField
    if (target === 'field') firstField = false
    return { heading, target, showInList, samples }
  })
}

const MARKS: [RegExp, Role][] = [
  [/^(eds?|edited by)\b\.?\s*/i, 'editor'],
  [/^(tr|trans|translated by)\b\.?\s*/i, 'translator'],
]
const SUFFIX = /\s*\((eds?|tr|trans|intro|illus)\.\)\s*$/i
const SUFFIX_ROLE: Record<string, Role> = {
  ed: 'editor',
  eds: 'editor',
  tr: 'translator',
  trans: 'translator',
  intro: 'contributor',
  illus: 'contributor',
}

/**
 * Names and roles from an author cell, such as "Homer, tr. Robert Fagles", "John Muir (ed. Tim
 * Flinders)" or "Ann Lee & Bo Ek (eds.)". Names are separated by a comma, ";", "&" or "with".
 */
export function parseCredits(cell: string): NamedCredit[] {
  const text = cell.replace(/\((eds?\.|tr\.|trans\.)\s+([^)]+)\)/gi, ', $1 $2')
  return text.split(/[,;]\s*(?=(?:eds?|tr|trans)\.\s)/i).flatMap((part) => {
    let names = part.trim()
    let role: Role = 'author'
    const mark = MARKS.find(([re]) => re.test(names) && /^\w+\.|^\w+ by /i.test(names))
    if (mark) {
      names = names.replace(mark[0], '')
      role = mark[1]
    }
    const suffix = SUFFIX.exec(names)
    if (suffix) {
      names = names.slice(0, suffix.index)
      role = SUFFIX_ROLE[suffix[1]!.toLowerCase()]!
    }
    return names
      .split(/\s*[,;&]\s*|\s+with\s+/i)
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => ({ name, role }))
  })
}

export function parseOwnership(cell: string): Ownership | undefined {
  const s = cell.trim().toLowerCase()
  if (/^(yes|y|true|own|owned|have)$/.test(s)) return 'owned'
  if (/^(sample|sample only)$/.test(s)) return 'sample'
  if (/^(wishlist|wish list|want|to buy)$/.test(s)) return 'wishlist'
  if (/^(borrowed|library|loan)$/.test(s)) return 'borrowed'
  if (/^(no|n|false|not owned|not-owned|none)$/.test(s)) return 'not-owned'
  return undefined
}

export function parseStatus(cell: string): Status | undefined {
  const s = cell.trim().toLowerCase()
  if (STATUSES.includes(s as Status)) return s as Status
  if (/^(read|finished|yes|y|true|completed)$/.test(s)) return 'done'
  if (/^(reading|in progress|started|currently reading)$/.test(s)) return 'in-progress'
  if (/^(to read|to-read|unread|want to read|planned|no|n|false)$/.test(s)) return 'todo'
  return undefined
}

const isUrl = (s: string) => {
  try {
    return ['http:', 'https:'].includes(new URL(s).protocol)
  } catch {
    return false
  }
}

/**
 * Turns rows into library records. A value that doesn't fit its column, such as the year
 * "c. 1321", is kept in the notes under the column's heading rather than dropped.
 */
export function toRecords(
  { rows }: Table,
  columns: Column[],
  type: MediaType,
): { records: ImportRecord[]; untitled: number } {
  const records: ImportRecord[] = []
  let untitled = 0
  for (const row of rows) {
    const record: ImportRecord = {
      type,
      title: '',
      credits: [],
      status: 'none',
      tags: [],
      fields: {},
    }
    const notes: string[] = []
    columns.forEach(({ heading, target }, i) => {
      const cell = (row[i] ?? '').trim()
      if (!cell) return
      const keep = () => notes.push(`${heading}: ${cell}`)
      if (target === 'title') record.title = cell
      else if (target === 'credits') record.credits = parseCredits(cell)
      else if (target === 'year') {
        if (/^\d{1,4}$/.test(cell)) record.year = Number(cell)
        else keep()
      } else if (target === 'status') {
        const status = parseStatus(cell)
        if (status) record.status = status
        else keep()
      } else if (target === 'ownership') {
        const ownership = parseOwnership(cell)
        if (ownership) record.ownership = ownership
        else keep()
      } else if (target === 'best') {
        if (/^(yes|y|true|x|1|best)$/i.test(cell)) record.best = true
        else if (!/^(no|n|false|0)$/i.test(cell)) keep()
      } else if (target === 'link') {
        if (isUrl(cell)) {
          record.link = cell
          const work = /^https?:\/\/openlibrary\.org\/works\/(OL\d+W)/.exec(cell)?.[1]
          // So a search in the app knows this book is already saved.
          if (work && type === 'book') record.externalIds = { openLibrary: work }
        } else keep()
      } else if (target === 'cover') {
        if (isUrl(cell)) record.coverUrl = cell
        else keep()
      } else if (target === 'tags') record.tags.push(...cell.split(/[;,]/))
      else if (target === 'notes') {
        if (/^(notes?|description)$/i.test(heading)) notes.push(cell)
        else keep()
      } else if (target === 'field')
        record.fields[heading] = [...(record.fields[heading] ?? []), ...list(cell)]
    })
    if (notes.length) record.notes = notes.join('\n\n')
    if (record.title) records.push(record)
    else untitled++
  }
  return { records, untitled }
}
