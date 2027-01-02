import type { MergeInput, MergeOutput } from '@norn-apps/git-sync'
import type {
  FieldValues,
  Item,
  Person,
  Progress,
  Quote,
  ReadDates,
  Reading,
} from '../model/types.ts'
import {
  parseArticle,
  parseField,
  parseGoal,
  parseItem,
  parseList,
  parsePerson,
  parseReading,
  toFileText,
} from '../storage/files.ts'

/**
 * Merging an item or person file edited on two devices (docs/PLAN.md, "Storage and sync").
 * Fields changed on one side only are taken from that side. A field changed differently on
 * both goes to whichever device saved the item last ("last edit wins"), and the losing value
 * is kept as a conflict the user can review and restore.
 */
export interface SyncConflict {
  path: string
  title: string
  field: string
  /** The value now in the library. */
  kept: unknown
  /** The value that lost, which the user can bring back. */
  other: unknown
  /** Where the losing value came from. */
  otherFrom: 'this device' | 'another device'
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const tagKey = (t: string) => t.toLocaleLowerCase()

/** Tags as sets: additions from both sides, removals from both sides, ignoring case. */
export function mergeTags(base: string[], ours: string[], theirs: string[]): string[] {
  const baseKeys = new Set(base.map(tagKey))
  const oursKeys = new Set(ours.map(tagKey))
  const theirsKeys = new Set(theirs.map(tagKey))
  const removed = new Set([...baseKeys].filter((k) => !oursKeys.has(k) || !theirsKeys.has(k)))
  const out: string[] = []
  const seen = new Set<string>()
  for (const t of [...ours, ...theirs]) {
    const k = tagKey(t)
    if (!seen.has(k) && !removed.has(k)) {
      seen.add(k)
      out.push(t)
    }
  }
  return out
}

/** Each field's options merge as tags do. */
export function mergeFieldValues(
  base: FieldValues = {},
  ours: FieldValues = {},
  theirs: FieldValues = {},
): FieldValues | undefined {
  const out: FieldValues = {}
  for (const id of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    const values = mergeTags(base[id] ?? [], ours[id] ?? [], theirs[id] ?? [])
    if (values.length) out[id] = values
  }
  return Object.keys(out).length ? out : undefined
}

type Fields = Record<string, unknown>

/** Field-by-field three-way merge. `oursWins` settles fields changed differently on both. */
function mergeFields(
  base: Fields,
  ours: Fields,
  theirs: Fields,
  oursWins: boolean,
  skip: Set<string>,
  onConflict: (field: string, kept: unknown, other: unknown) => void,
): Fields {
  const out: Fields = {}
  const keys = new Set([...Object.keys(ours), ...Object.keys(theirs)])
  for (const k of keys) {
    if (skip.has(k)) continue
    const b = base[k]
    const o = ours[k]
    const t = theirs[k]
    if (same(o, t) || same(t, b)) out[k] = o
    else if (same(o, b)) out[k] = t
    else {
      const [kept, other] = oursWins ? [o, t] : [t, o]
      out[k] = kept
      onConflict(k, kept, other)
    }
  }
  // JSON drops undefined; keep the object tidy for comparison.
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return out
}

/** Reads match by ID. Each date is taken from the side that changed it, ours if both did. */
function mergeReads(
  base: ReadDates[] = [],
  ours: ReadDates[] = [],
  theirs: ReadDates[] = [],
): ReadDates[] | undefined {
  const find = (list: ReadDates[], id: string) => list.find((r) => r.id === id)
  const out: ReadDates[] = []
  for (const id of new Set([...ours, ...theirs].map((r) => r.id))) {
    const [was, mine, other] = [find(base, id), find(ours, id), find(theirs, id)]
    if (!mine || !other) {
      const left = (mine ?? other)!
      if (!was || !same(was, left)) out.push(left)
      continue
    }
    const pick = (k: 'started' | 'finished') => (mine[k] === was?.[k] ? other[k] : mine[k])
    out.push({ id, started: pick('started'), finished: pick('finished') })
  }
  return out.length ? out : undefined
}

/** Where the user got to is simply the latest word on it; nobody needs asking. */
function mergeProgress(base?: Progress, ours?: Progress, theirs?: Progress) {
  if (same(ours, theirs) || same(theirs, base)) return ours
  if (same(ours, base)) return theirs
  return (ours?.updatedAt ?? '') >= (theirs?.updatedAt ?? '') ? ours : theirs
}

const byId = (list: Quote[]) => new Map(list.map((q) => [q.id, q]))

/**
 * Quotes merge one by one, matched by ID. One removed on one device and edited on the other
 * is kept; one edited on both goes to its later edit, and the other wording is reported.
 */
function mergeQuotes(
  base: Quote[] = [],
  ours: Quote[] = [],
  theirs: Quote[] = [],
  onConflict: (kept: string, other: string, oursWins: boolean) => void,
): Quote[] | undefined {
  const [b, o, t] = [byId(base), byId(ours), byId(theirs)]
  const out: Quote[] = []
  for (const id of new Set([...o.keys(), ...t.keys()])) {
    const [was, mine, other] = [b.get(id), o.get(id), t.get(id)]
    if (!mine || !other) {
      const left = (mine ?? other)!
      if (!was || !same(was, left)) out.push(left)
      continue
    }
    const oursWins = mine.updatedAt >= other.updatedAt
    const merged = mergeFields(
      (was ?? {}) as unknown as Fields,
      mine as unknown as Fields,
      other as unknown as Fields,
      oursWins,
      new Set(['fields', 'createdAt', 'updatedAt']),
      (_, kept, lost) => onConflict(String(kept ?? ''), String(lost ?? ''), oursWins),
    ) as unknown as Quote
    out.push({
      ...merged,
      fields: mergeFieldValues(was?.fields, mine.fields, other.fields),
      createdAt: mine.createdAt,
      updatedAt: oursWins ? mine.updatedAt : other.updatedAt,
    })
  }
  return out.length ? out : undefined
}

export function mergeItemFiles(input: MergeInput): MergeOutput<SyncConflict> {
  const { path } = input
  const conflicts: SyncConflict[] = []
  let ours: Item | null
  let theirs: Item | null
  let base: Item | null
  try {
    ours = input.ours === null ? null : parseItem(input.ours)
    theirs = input.theirs === null ? null : parseItem(input.theirs)
    base = input.base === null ? null : parseItem(input.base)
  } catch {
    // One side is unreadable (say, a newer app version wrote it). Keep this device's file.
    return {
      content: input.ours ?? input.theirs,
      conflicts: [
        {
          path,
          title: path,
          field: 'file',
          kept: 'this device’s copy',
          other: 'a copy this app version couldn’t read',
          otherFrom: 'another device',
        },
      ],
    }
  }

  // Deleted on one side and edited on the other: keep the edited copy.
  if (!ours || !theirs) {
    const kept = (ours ?? theirs)!
    return {
      content: toFileText(kept),
      conflicts: [
        {
          path,
          title: kept.title,
          field: 'removed',
          kept: 'kept in the library',
          other: 'removed',
          otherFrom: ours ? 'another device' : 'this device',
        },
      ],
    }
  }

  const oursWins = ours.updatedAt >= theirs.updatedAt
  const merged = mergeFields(
    (base ?? {}) as unknown as Fields,
    ours as unknown as Fields,
    theirs as unknown as Fields,
    oursWins,
    new Set([
      'tags',
      'fields',
      'quotes',
      'reads',
      'progress',
      'editedFields',
      'createdAt',
      'updatedAt',
    ]),
    (field, kept, other) =>
      conflicts.push({
        path,
        title: (oursWins ? ours : theirs).title,
        field,
        kept,
        other,
        otherFrom: oursWins ? 'another device' : 'this device',
      }),
  ) as unknown as Item

  const item: Item = {
    ...merged,
    tags: mergeTags(base?.tags ?? [], ours.tags, theirs.tags),
    fields: mergeFieldValues(base?.fields, ours.fields, theirs.fields),
    quotes: mergeQuotes(base?.quotes, ours.quotes, theirs.quotes, (kept, other, mineWon) =>
      conflicts.push({
        path,
        title: (oursWins ? ours : theirs).title,
        field: 'quotes',
        kept,
        other,
        otherFrom: mineWon ? 'another device' : 'this device',
      }),
    ),
    reads: mergeReads(base?.reads, ours.reads, theirs.reads),
    progress: mergeProgress(base?.progress, ours.progress, theirs.progress),
    editedFields: [...new Set([...ours.editedFields, ...theirs.editedFields])],
    createdAt: ours.createdAt <= theirs.createdAt ? ours.createdAt : theirs.createdAt,
    updatedAt: ours.updatedAt >= theirs.updatedAt ? ours.updatedAt : theirs.updatedAt,
  }
  // Re-parse so a bad mix (it shouldn't happen) fails here, not on the next launch.
  return { content: toFileText(parseItem(JSON.stringify(item))), conflicts }
}

export function mergePersonFiles(input: MergeInput): MergeOutput<SyncConflict> {
  // Only categories, genres, the flag and quotes can be edited in the app. The first two merge as
  // tags do;
  // the flag is taken from the side that changed it; quotes merge as a book's do.
  if (input.ours === null || input.theirs === null)
    return { content: input.ours ?? input.theirs, conflicts: [] }
  try {
    const ours = parsePerson(input.ours)
    const theirs = parsePerson(input.theirs)
    const base = input.base === null ? null : parsePerson(input.base)
    const categories = mergeTags(
      base?.categories ?? [],
      ours.categories ?? [],
      theirs.categories ?? [],
    )
    const genres = mergeTags(base?.genres ?? [], ours.genres ?? [], theirs.genres ?? [])
    const conflicts: SyncConflict[] = []
    const person: Person = {
      ...theirs,
      categories: categories.length ? categories : undefined,
      genres: genres.length ? genres : undefined,
      best: ours.best !== base?.best ? ours.best : theirs.best,
      quotes: mergeQuotes(base?.quotes, ours.quotes, theirs.quotes, (kept, other, mineWon) =>
        conflicts.push({
          path: input.path,
          title: ours.name,
          field: 'quotes',
          kept,
          other,
          otherFrom: mineWon ? 'another device' : 'this device',
        }),
      ),
      externalIds: { ...ours.externalIds, ...theirs.externalIds },
    }
    return { content: toFileText(person), conflicts }
  } catch {
    return { content: input.ours, conflicts: [] }
  }
}

/** Each description goes to the side that changed it, or to the later edit when both did. */
function mergeDescriptions(
  base: Record<string, string> = {},
  ours: Record<string, string> = {},
  theirs: Record<string, string> = {},
  oursWins: boolean,
) {
  const merged = mergeFields(base, ours, theirs, oursWins, new Set(), () => {}) as Record<
    string,
    string
  >
  return Object.keys(merged).length ? merged : undefined
}

/** A field's options merge as tags do; its name and list setting go to the later edit. */
export function mergeFieldFiles(input: MergeInput): MergeOutput<SyncConflict> {
  if (input.ours === null || input.theirs === null)
    return { content: input.ours ?? input.theirs, conflicts: [] }
  try {
    const ours = parseField(input.ours)
    const theirs = parseField(input.theirs)
    const base = input.base === null ? null : parseField(input.base)
    const later = ours.updatedAt >= theirs.updatedAt ? ours : theirs
    return {
      content: toFileText({
        ...later,
        options: mergeTags(base?.options ?? [], ours.options, theirs.options),
        descriptions: mergeDescriptions(
          base?.descriptions,
          ours.descriptions,
          theirs.descriptions,
          later === ours,
        ),
      }),
      conflicts: [],
    }
  } catch {
    return { content: input.ours, conflicts: [] }
  }
}

/** A goal is one number: the later edit is the goal. */
export function mergeGoalFiles(input: MergeInput): MergeOutput<SyncConflict> {
  const { ours, theirs } = input
  if (ours === null || theirs === null) return { content: ours ?? theirs, conflicts: [] }
  try {
    const oursWins = parseGoal(ours).updatedAt >= parseGoal(theirs).updatedAt
    return { content: oursWins ? ours : theirs, conflicts: [] }
  } catch {
    return { content: ours, conflicts: [] }
  }
}

/** Parts of a record match by ID. One removed on one device stays removed, unless the other changed it. */
function mergeById<T extends { id: string }>(
  base: T[],
  ours: T[],
  theirs: T[],
  oursWins: boolean,
): T[] {
  const find = (list: T[], id: string) => list.find((s) => s.id === id)
  const out: T[] = []
  for (const id of new Set([...ours, ...theirs].map((s) => s.id))) {
    const [was, mine, other] = [find(base, id), find(ours, id), find(theirs, id)]
    if (mine && other) {
      const merged = mergeFields(
        { ...was },
        { ...mine },
        { ...other },
        oursWins,
        new Set(),
        () => {},
      )
      out.push(merged as unknown as T)
    } else if (!was || !same(was, mine ?? other)) out.push((mine ?? other)!)
  }
  return out
}

/** What it's about can be a paragraph of the user's, so when both changed it both are kept. */
const bothReworded = (base: About | null, ours: About, theirs: About) =>
  ![ours.about, theirs.about].some((a) => !a || a === base?.about) && ours.about !== theirs.about
type About = { about?: string }

/**
 * An article to write merges without asking: the later edit wins, except that what it's to
 * cover keeps both wordings, since that can be a paragraph of the user's.
 */
export function mergeArticleFiles(input: MergeInput): MergeOutput<SyncConflict> {
  if (input.ours === null || input.theirs === null)
    return { content: input.ours ?? input.theirs, conflicts: [] }
  try {
    const ours = parseArticle(input.ours)
    const theirs = parseArticle(input.theirs)
    const base = input.base === null ? null : parseArticle(input.base)
    const oursWins = ours.updatedAt >= theirs.updatedAt
    const later = oursWins ? ours : theirs
    const merged = mergeFields(
      { ...base },
      { ...ours },
      { ...theirs },
      oursWins,
      new Set(['sources', 'updatedAt']),
      () => {},
    )
    if (bothReworded(base, ours, theirs))
      merged.about = `${later.about}\n\n${(oursWins ? theirs : ours).about}`
    return {
      content: toFileText({
        ...later,
        about: undefined,
        ...merged,
        sources: mergeById(base?.sources ?? [], ours.sources, theirs.sources, oursWins),
      }),
      conflicts: [],
    }
  } catch {
    return { content: input.ours, conflicts: [] }
  }
}

/** As `mergeById`, in the order of the device that changed it, or of ours if both did. */
function mergeInOrder<T extends { id: string }>(
  base: T[],
  ours: T[],
  theirs: T[],
  oursWins: boolean,
): T[] {
  const order = (list: T[]) => list.map((e) => e.id)
  return same(order(ours), order(base))
    ? mergeById(base, theirs, ours, !oursWins)
    : mergeById(base, ours, theirs, oursWins)
}

/** A reading list merges without asking, entry by entry, so ticks and additions on both are kept. */
export function mergeListFiles(input: MergeInput): MergeOutput<SyncConflict> {
  if (input.ours === null || input.theirs === null)
    return { content: input.ours ?? input.theirs, conflicts: [] }
  try {
    const ours = parseList(input.ours)
    const theirs = parseList(input.theirs)
    const base = input.base === null ? null : parseList(input.base)
    const oursWins = ours.updatedAt >= theirs.updatedAt
    const later = oursWins ? ours : theirs
    const sections = mergeInOrder(base?.sections ?? [], ours.sections, theirs.sections, oursWins)
    const merged = mergeFields(
      { ...base },
      { ...ours },
      { ...theirs },
      oursWins,
      new Set(['sections', 'entries', 'updatedAt']),
      () => {},
    )
    if (bothReworded(base, ours, theirs))
      merged.about = `${later.about}\n\n${(oursWins ? theirs : ours).about}`
    return {
      content: toFileText({
        ...later,
        about: undefined,
        ...merged,
        sections,
        entries: mergeInOrder(base?.entries ?? [], ours.entries, theirs.entries, oursWins),
      }),
      conflicts: [],
    }
  } catch {
    return { content: input.ours, conflicts: [] }
  }
}

/** Merges as an article does: the later edit wins, but both accounts of what it says are kept. */
export function mergeReadingFiles(input: MergeInput): MergeOutput<SyncConflict> {
  if (input.ours === null || input.theirs === null)
    return { content: input.ours ?? input.theirs, conflicts: [] }
  try {
    const ours = parseReading(input.ours)
    const theirs = parseReading(input.theirs)
    const base = input.base === null ? null : parseReading(input.base)
    const oursWins = ours.updatedAt >= theirs.updatedAt
    const [later, earlier] = oursWins ? [ours, theirs] : [theirs, ours]
    const merged = mergeFields(
      { ...base },
      { ...ours },
      { ...theirs },
      oursWins,
      new Set(['v', 'id', 'fields', 'createdAt', 'updatedAt']),
      () => {},
    )
    if (bothReworded(base, ours, theirs)) merged.about = `${later.about}\n\n${earlier.about}`
    return {
      content: toFileText({
        ...(merged as unknown as Reading),
        v: 1,
        id: later.id,
        fields: mergeFieldValues(base?.fields, ours.fields, theirs.fields),
        createdAt: later.createdAt,
        updatedAt: later.updatedAt,
      }),
      conflicts: [],
    }
  } catch {
    return { content: input.ours, conflicts: [] }
  }
}

export function mergeLibraryFile(input: MergeInput): MergeOutput<SyncConflict> {
  if (input.path.startsWith('fields/')) return mergeFieldFiles(input)
  if (input.path.startsWith('goals/')) return mergeGoalFiles(input)
  if (input.path.startsWith('articles/')) return mergeArticleFiles(input)
  if (input.path.startsWith('readings/')) return mergeReadingFiles(input)
  if (input.path.startsWith('lists/')) return mergeListFiles(input)
  return input.path.startsWith('people/') ? mergePersonFiles(input) : mergeItemFiles(input)
}

/** The files the library syncs; anything else in the repository is left alone. */
export const isLibraryFile = (path: string) =>
  /^(items|people|fields|goals|articles|readings|lists)\/[^/]+\.json$/.test(path)
