import type { ArticleGoal, ArticleSource, ListEntry, Reading, ReadingList } from '../model/types.ts'

/**
 * Articles to write were kept in files of their own before they became reading lists. Another
 * device can still send one, so they're taken in as lists whenever they turn up.
 */
const fold = (s = '') =>
  s
    .toLocaleLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** A copy's name without its ending: a PDF may since have been replaced by its text. */
const stem = (file: string) => file.replace(/\.\w+$/, '')

const isOf = (s: ArticleSource) => (r: Reading) =>
  (Boolean(s.file && r.file) && stem(r.file!) === stem(s.file!)) ||
  (fold(r.title) === fold(s.title) && fold(r.by) === fold(s.by))

/**
 * An article as a list, with the readings to write for it. A source that's neither a book of the
 * library's nor one of its readings becomes a reading, under the source's own ID, so that two
 * devices make the same one.
 */
export function listOf(
  article: ArticleGoal,
  known: readonly Reading[],
  old?: ReadingList,
): { list: ReadingList; readings: Reading[] } {
  const made = new Map<string, Reading>()
  const entryOf = ({ id, title, by, link, file, used, itemId }: ArticleSource): ListEntry[] => {
    const done = used || undefined
    const entry = { id, title, by, done }
    if (itemId && !link && !file) return [{ ...entry, itemId }]
    const all = [...made.values(), ...known]
    const sameLink = all.filter((r) => link && r.link === link)
    // Some sites have one address for many things.
    const found =
      all.find(isOf({ id, title, by, file })) ?? (sameLink.length === 1 ? sameLink[0] : undefined)
    const reading: Reading = found ?? {
      v: 1,
      id,
      title,
      by,
      link,
      file,
      createdAt: article.createdAt,
      updatedAt: article.updatedAt,
    }
    if (!found || (link && !found.link) || (file && !found.file))
      made.set(reading.id, {
        ...reading,
        link: reading.link ?? link,
        file: reading.file ?? file,
      })
    const ofReading = { ...entry, readingId: reading.id }
    // A book with a copy of something from it beside it was one source, and is two entries.
    return itemId
      ? [
          { ...entry, itemId },
          { ...ofReading, id: `${id}-copy` },
        ]
      : [ofReading]
  }
  const entries = article.sources.flatMap(entryOf)
  const { id, title, about, stage, createdAt, updatedAt } = article
  const list: ReadingList = old
    ? {
        ...old,
        entries: [
          ...old.entries,
          ...entries.filter((e) => !old.entries.some((o) => o.id === e.id)),
        ],
      }
    : { v: 1, id, title, about, stage, sections: [], entries, createdAt, updatedAt }
  return { list, readings: [...made.values()] }
}
