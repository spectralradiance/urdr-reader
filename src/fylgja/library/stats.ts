import type { Item } from '../model/types.ts'

/** A book finished on a day. Read twice in a year, it counts twice. */
export interface Finish {
  item: Item
  day: string
}

export interface YearStats {
  year: number
  finishes: Finish[]
  /** Books finished in each month, January first. */
  months: number[]
  pages: number
  /** Finished books whose length isn't known, and so aren't in `pages`. */
  withoutPages: number
  averageRating?: number
  longest?: Item
  shortest?: Item
  categories: { name: string; count: number }[]
}

const finishesOf = (items: Item[]): Finish[] =>
  items
    .filter((i) => i.type === 'book')
    .flatMap((item) =>
      (item.reads ?? []).flatMap((r) => (r.finished ? [{ item, day: r.finished }] : [])),
    )

/** Years with something finished in them, latest first. */
export const yearsRead = (items: Item[]): number[] =>
  [...new Set(finishesOf(items).map((f) => Number(f.day.slice(0, 4))))].toSorted((a, b) => b - a)

export function yearStats(items: Item[], year: number): YearStats {
  const finishes = finishesOf(items)
    .filter((f) => Number(f.day.slice(0, 4)) === year)
    .toSorted((a, b) => a.day.localeCompare(b.day))
  const months = Array.from({ length: 12 }, () => 0)
  for (const f of finishes) months[Number(f.day.slice(5, 7)) - 1]!++

  const books = [...new Set(finishes.map((f) => f.item))]
  const rated = books.flatMap((b) => b.rating ?? [])
  const byLength = books.filter((b) => b.pages).toSorted((a, b) => a.pages! - b.pages!)
  const counts = new Map<string, number>()
  for (const tag of books.flatMap((b) => b.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return {
    year,
    finishes,
    months,
    pages: finishes.reduce((n, f) => n + (f.item.pages ?? 0), 0),
    withoutPages: finishes.filter((f) => !f.item.pages).length,
    averageRating: rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : undefined,
    longest: byLength.at(-1),
    shortest: byLength.length > 1 ? byLength[0] : undefined,
    categories: [...counts]
      .map(([name, count]) => ({ name, count }))
      .toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8),
  }
}
