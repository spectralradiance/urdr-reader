import { inShort, numbered, type Work } from './match.ts'

/**
 * Having a model choose, from works there really are, those that go with something the user has
 * described. It never names any itself: small models make up titles.
 */
export interface Aim {
  name: string
  about?: string
  /** Titles already there. */
  has: string[]
}
export interface ChooseAsk {
  aim: Aim
  works: Work[]
}

const aimed = ({ name, about, has }: Aim) =>
  [
    `It’s for: ${name}${about ? `. ${inShort(about, 600)}` : ''}`,
    ...(has.length ? [`Already there: ${has.map((t) => inShort(t, 60)).join('; ')}`] : []),
  ].join('\n')

const listed = (works: Work[], most: number) =>
  works
    .map(
      (w, i) =>
        `${i + 1}. ${inShort(w.title, 120)}${w.by ? ` (${inShort(w.by, 60)})` : ''}${w.about ? `. ${inShort(w.about, most)}` : ''}`,
    )
    .join('\n')

/** A first look through many, for those worth a closer one. */
export const pickPrompt = ({ aim, works }: ChooseAsk) => ({
  system:
    'You help a reader choose what to read for something they describe. From the works given, pick those that are clearly about it, from what you know of them. A shared word isn’t enough. Most works don’t belong, and often none do. Answer with only the numbers of those that do, separated by commas, or 0.',
  text: `${aimed(aim)}\n\nWorks:\n${listed(works, 120)}`,
})
export const readPicks = (answer: string, { works }: ChooseAsk) => [
  ...new Set(
    (answer.match(/\d+/g) ?? [])
      .map((n) => Number(n) - 1)
      .filter((n) => n >= 0 && n < works.length),
  ),
]

export const markPrompt = ({ aim, works }: ChooseAsk) => ({
  system:
    'You help a reader choose what to read for something they describe. Mark how well each work fits it: 9 or 10 for one it would be missing without, 5 for one that only touches on it, 0 for one that has nothing to do with it or that you don’t know. They read as an interested adult, so mark down children’s books, school textbooks, manuals and laboratory handbooks. Use the whole range. Answer with one line for each work and nothing else: its number, a colon, and the mark.',
  text: `${aimed(aim)}\n\nWorks:\n${listed(works, 200)}`,
})
/** From 0 to 10; 0 for one that was passed over. */
export function readMarks(answer: string, { works }: ChooseAsk) {
  const lines = numbered(answer, works.length)
  return works.map((_, i) => Math.min(10, Number(/^\d+/.exec(lines.get(i) ?? '')?.[0] ?? 0)))
}

export const whyPrompt = ({ aim, works }: ChooseAsk) => ({
  system:
    'A reader is choosing what to read for something they describe. Say what each work has to do with it, in at most 18 plain words, from what the work is about. Don’t praise it or repeat its title. Answer with one line for each work and nothing else: its number, a colon, and the words.',
  text: `${aimed(aim)}\n\nWorks:\n${listed(works, 300)}`,
})
export function readWhys(answer: string, { works }: ChooseAsk) {
  const lines = numbered(answer, works.length)
  return works.map(({ title }, i) => {
    const line = lines.get(i) ?? ''
    // Some say the title again all the same. One that goes on into a sentence needs it.
    const after = line.toLowerCase().startsWith(title.toLowerCase()) ? line.slice(title.length) : ''
    return (
      (/^(\s*\([^)]*\)\.?)?\s*:/.test(after) ? after.replace(/^[^:]*:\s*/, '') : line) || undefined
    )
  })
}

export const subjectsPrompt = ({ aim }: { aim: Aim }) => ({
  system:
    'You help a reader find books in a library catalog. For what they describe, name the 8 subject headings its books would be shelved under, as libraries write them: one to three plain words each, such as “Mycology” or “Animal rights”. Go from the most fitting to the widest. Answer with one heading a line and nothing else.',
  text: aimed(aim),
})
/** Of subjects that books like those there are under, the ones to look along. */
export interface HeadingsAsk {
  aim: Aim
  headings: string[]
}
export const headingsPrompt = ({ aim, headings }: HeadingsAsk) => ({
  system:
    'You help a reader find books in a library catalog. Of these subject headings, choose the 8 whose shelves would hold the most books about what they describe, the best first. Leave out those so wide that most of their books would be about something else, and those in other languages than English. Answer with only their numbers, separated by commas.',
  text: `${aimed(aim)}\n\nHeadings:\n${headings.map((h, i) => `${i + 1}. ${h}`).join('\n')}`,
})
export const readHeadings = (answer: string, { aim, headings }: HeadingsAsk) =>
  readPicks(answer, { aim, works: headings.map((title) => ({ title })) })
    .slice(0, 8)
    .map((i) => headings[i])

export const readSubjects = (answer: string) =>
  [
    ...new Set(
      answer
        .split('\n')
        .map((line) =>
          line
            .replace(/^[\s\d.)*-]+/, '')
            .replace(/["“”*:]/g, '')
            .trim(),
        )
        .filter((s) => s && s.split(' ').length <= 5),
    ),
  ].slice(0, 8)
