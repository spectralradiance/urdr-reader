import { describe, expect, it } from 'vitest'
import { align, bare, lastAt } from './align.ts'

const words = (text: string) => text.split(/\s+/).map(bare)
/** What each word on the page was matched with, for reading. */
const matched = (page: string, spoken: string) => {
  const said = words(spoken)
  return align(words(page), said).map((i) => (i < 0 ? '-' : said[i]))
}
/** Many different words, so that every run of them occurs once. */
const talk = Array.from({ length: 600 }, (_, i) => `w${(i * 7919) % 6007}`)

describe('align', () => {
  it('passes over speakers’ names and mended words', () => {
    const spoken = 'So there used to live in our village a shaman whose name was Connor and he sang'
    const page =
      'Josh: So there used to live in our village a shaman whose name was Konor and he sang'
    expect(matched(page, spoken)).toEqual(words(page).map((w) => (/josh|konor/.test(w) ? '-' : w)))
  })

  it('finds a chapter from the middle, and nothing of the rest', () => {
    const at = align(talk.slice(200, 400), talk)
    expect(at).toEqual(Array.from({ length: 200 }, (_, i) => i + 200))
  })

  it('goes on after a passage only one of them has', () => {
    const extra = Array.from({ length: 500 }, (_, i) => `advert${i}`)
    const spoken = [...talk.slice(0, 300), ...extra, ...talk.slice(300)]
    const at = align(talk, spoken)
    expect(at[299]).toBe(299)
    expect(at[300]).toBe(800)
    expect(at.at(-1)).toBe(spoken.length - 1)
  })

  it('keeps to the order they’re said in when words are repeated', () => {
    const verse = 'the water is life the water is life and the river knows the water is life'
    const at = align(words(verse), words(verse))
    expect(at).toEqual(at.map((_, i) => i))
  })

  it('matches nothing with another text', () => {
    expect(
      align(
        talk,
        talk.map((w) => `x${w}`),
      ).every((i) => i === -1),
    ).toBe(true)
  })

  it('is quick with a long conversation', () => {
    const long = Array.from({ length: 20_000 }, (_, i) => `w${(i * i) % 997}`)
    const from = performance.now()
    align(
      long.filter((_, i) => i % 50),
      long,
    )
    expect(performance.now() - from).toBeLessThan(2000)
  })
})

it('finds the last at or before a time', () => {
  const times = [0, 1.5, 1.5, 4]
  const at = (t: number) => lastAt(times, t, (x) => x)
  expect([-1, 0, 1, 1.5, 3, 4, 9].map(at)).toEqual([-1, 0, 0, 2, 2, 3, 3])
})
