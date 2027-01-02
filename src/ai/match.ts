/**
 * Having a model say which of some described things a work belongs to. What they are is up to the
 * asker: categories for a book now, and as well the sections of a reading list.
 */

export interface Described {
  name: string
  /** What belongs in it, in the user's words. */
  description: string
  /** Titles already in it. */
  examples?: string[]
}

export interface Work {
  title: string
  by?: string
  year?: number
  /** What's known of it, such as notes. */
  about?: string
}

export interface MatchAsk {
  things: Described[]
  works: Work[]
  /** Each work goes in the one it fits best, rather than in all it fits. */
  one: boolean
}

export const inShort = (text: string, most: number) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > most ? `${line.slice(0, most - 1)}…` : line
}

export function matchPrompt({ things, works, one }: MatchAsk) {
  const system = `You sort works, mostly books, into a reader’s own categories. The reader has described what belongs in each.

Go by what a work is about, from what you know of it and what you’re told, and hold it against the descriptions. A shared word isn’t enough. ${
    one
      ? 'Give each work the one category it fits best.'
      : 'Give each work every category it clearly fits, which is often only one.'
  } If none clearly fits, or you don’t know what the work is about, answer 0.

Answer with one line for each work and nothing else: its number, a colon, and the numbers of its categories. For example:
1: ${one ? '4' : '4, 2'}
2: 0`
  const text = [
    'Categories:',
    ...things.map((t, i) => {
      const examples = t.examples?.length
        ? ` Already in it: ${t.examples.map((e) => inShort(e, 60)).join('; ')}.`
        : ''
      return `${i + 1}. ${t.name}: ${inShort(t.description, 600)}${examples}`
    }),
    '',
    'Works:',
    ...works.map((w, i) => {
      const from = [w.by && `by ${inShort(w.by, 100)}`, w.year].filter(Boolean).join(', ')
      return `${i + 1}. ${inShort(w.title, 200)}${from ? ` (${from})` : ''}${w.about ? `. ${inShort(w.about, 400)}` : ''}`
    }),
  ].join('\n')
  return { system, text }
}

/** Each numbered line of an answer, by its number counted from 0. */
export function numbered(answer: string, count: number): Map<number, string> {
  const lines = new Map<number, string>()
  for (const line of answer.split('\n')) {
    const [, n, rest] = /^[\s*#-]*(\d+)\**\s*[:.)]\**\s*(.*)$/.exec(line) ?? []
    const at = Number(n) - 1
    if (n && at >= 0 && at < count && !lines.has(at)) lines.set(at, rest.trim())
  }
  return lines
}

/** For each work, which things it goes in, by their place in the list; undefined where it isn't said. */
export function readMatches(answer: string, { things, works, one }: MatchAsk) {
  const lines = numbered(answer, works.length)
  return works.map((_, i): number[] | undefined => {
    const line = lines.get(i)
    if (line === undefined) return undefined
    // A name after a number, in brackets or not, may have numbers of its own.
    const found = line
      .replace(/\(.*?\)/g, '')
      .split(/[,;]/)
      .flatMap((part) => /^\s*(\d+)\b/.exec(part)?.[1] ?? [])
      .map((n) => Number(n) - 1)
      .filter((n) => n >= 0 && n < things.length)
    return [...new Set(found)].slice(0, one ? 1 : undefined)
  })
}

export interface DescribeAsk {
  /** What the categories are of, such as the group's name. */
  group: string
  things: { name: string; examples: string[] }[]
  /** Others beside them, which these should be told apart from. */
  others: string[]
}

export function describePrompt({ group, things, others }: DescribeAsk) {
  const system = `You write short descriptions of the categories in a reader’s library, which are then used to decide which books belong in each. Go by a category’s name, by the group it’s in, and by what’s in it already. Say what a book in it is about, in one plain sentence of at most 30 words, and what sets it apart from the others where they’re close. Don’t name books.

Answer with one line for each category and nothing else: its number, a colon, and the description.`
  const text = [
    `The group: ${group}`,
    ...(others.length ? [`Others in it: ${others.map((o) => inShort(o, 80)).join('; ')}`] : []),
    '',
    'Describe these:',
    ...things.map(
      (t, i) =>
        `${i + 1}. ${t.name}${t.examples.length ? `. In it: ${t.examples.map((e) => inShort(e, 60)).join('; ')}` : ''}`,
    ),
  ].join('\n')
  return { system, text }
}

export const readDescriptions = (answer: string, { things }: DescribeAsk) => {
  const lines = numbered(answer, things.length)
  return things.map(({ name }, i) => {
    const line = lines.get(i)
    // Some models say the name again first.
    const said = line?.toLowerCase().startsWith(`${name.toLowerCase()}:`)
    return (said ? line?.slice(name.length + 1).trim() : line) || undefined
  })
}
