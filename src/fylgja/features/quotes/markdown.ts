import type { SavedQuote } from '../../library/library.ts'
import type { Quote } from '../../model/types.ts'

/** "Homer, The Odyssey, Book II", with the ebook's number for one from Project Gutenberg. */
export function citationOf({ item, person, quote }: SavedQuote, names: string[]): string {
  const hosted = /^pg(\d+)$/.exec(quote.passage?.bookId ?? '')?.[1]
  const source = hosted ? ` (Project Gutenberg #${hosted})` : ''
  const whose = item ? [names.join(', '), item.title] : [person.name]
  return [...whose, quote.location].filter(Boolean).join(', ') + source
}

/** Quotes under a heading for each book or person, in the order of the book where that's known. */
export function toMarkdown(quotes: SavedQuote[], namesOf: (saved: SavedQuote) => string[]): string {
  const groups = new Map<string, SavedQuote[]>()
  for (const saved of quotes) {
    const key = `${saved.owner.kind}/${saved.owner.id}`
    groups.set(key, [...(groups.get(key) ?? []), saved])
  }
  const place = (q: Quote) =>
    q.passage ? q.passage.chapterIndex * 1e6 + q.passage.start.block : Infinity
  const sections = [...groups.values()].map((list) => {
    const { item, person } = list[0]!
    const link = item?.link ? ` · ${item.link}` : ''
    const heading = item
      ? `## ${item.title}\n\n${namesOf(list[0]!).join(', ') || 'Anonymous'}${link}`
      : `## ${person!.name}`
    const body = list
      .map(({ quote }) => quote)
      .toSorted((a, b) => {
        const [x, y] = [place(a), place(b)]
        return x === y ? a.createdAt.localeCompare(b.createdAt) : x - y
      })
      .map((q) => {
        const from = [q.location, q.source && `[${q.source.name}](${q.source.url})`]
          .filter(Boolean)
          .join(' · ')
        return [
          `> ${q.text.replace(/\n/g, '\n> ')}`,
          ...(from ? [`> — ${from}`] : []),
          ...(q.note ? ['', q.note] : []),
        ].join('\n')
      })
    return [heading, ...body].join('\n\n')
  })
  return `# Quotes from Urdr\n\n${sections.join('\n\n---\n\n')}\n`
}
