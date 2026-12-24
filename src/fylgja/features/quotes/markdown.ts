import type { Item, Quote } from '../../model/types.ts'

/** "Homer, The Odyssey, Book II", with the ebook's number for one from Project Gutenberg. */
export function citationOf(item: Item, quote: Quote, names: string[]): string {
  const hosted = /^pg(\d+)$/.exec(quote.passage?.bookId ?? '')?.[1]
  const source = hosted ? ` (Project Gutenberg #${hosted})` : ''
  return [names.join(', '), item.title, quote.location].filter(Boolean).join(', ') + source
}

/** Quotes under a heading for each item, in the order of the book where that's known. */
export function toMarkdown(
  quotes: { item: Item; quote: Quote }[],
  namesOf: (item: Item) => string[],
): string {
  const byItem = new Map<Item, Quote[]>()
  for (const { item, quote } of quotes) byItem.set(item, [...(byItem.get(item) ?? []), quote])
  const place = (q: Quote) =>
    q.passage ? q.passage.chapterIndex * 1e6 + q.passage.start.block : Infinity
  const sections = [...byItem].map(([item, list]) => {
    const link = item.link ? ` · ${item.link}` : ''
    const heading = `## ${item.title}\n\n${namesOf(item).join(', ') || 'Anonymous'}${link}`
    const body = list
      .toSorted((a, b) => {
        const [x, y] = [place(a), place(b)]
        return x === y ? a.createdAt.localeCompare(b.createdAt) : x - y
      })
      .map((q) =>
        [
          `> ${q.text.replace(/\n/g, '\n> ')}`,
          ...(q.location ? [`> — ${q.location}`] : []),
          ...(q.note ? ['', q.note] : []),
        ].join('\n'),
      )
    return [heading, ...body].join('\n\n')
  })
  return `# Quotes from Urdr\n\n${sections.join('\n\n---\n\n')}\n`
}
