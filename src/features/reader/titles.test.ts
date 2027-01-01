import { parseHTML } from 'linkedom'
import { describe, expect, it } from 'vitest'
import { buildSegments } from '../tts/segments.ts'
import { REPEAT, markRepeatedTitles, opensWithTitle } from './titles.ts'

function page(html: string, book: string, chapter: string) {
  const { document } = parseHTML(`<html><body><main>${html}</main></body></html>`)
  const main = document.querySelector('main') as unknown as HTMLElement
  const before = main.textContent
  markRepeatedTitles(main, book, chapter)
  // Marking never changes the text that quotes and positions are counted in.
  expect(main.textContent).toBe(before)
  return { main, shown: buildSegments(main).map((s) => s.text) }
}
const body = `<p>${'Our present ideas about motion date back to Galileo and Newton. '.repeat(4)}</p>`

it('knows a text that leaves out its own title', () => {
  const poem = '<p>Mary Oliver</p><p>You do not have to be good.</p>'
  const opens = (html: string) => opensWithTitle(page(html, '', '').main, 'Wild Geese')
  expect(opens(poem)).toBe(false)
  expect(opens(`<h2>Wild geese</h2>${poem}`)).toBe(true)
})

describe('repeated titles', () => {
  it('shows the book’s title once where it opens with it three times', () => {
    const { main, shown } = page(
      `<h1>A Brief History of Time</h1><div><h1>A Brief History of Time</h1></div><div><p>A Brief History of Time</p><p>by Hawking, Stephen</p>${body}</div>`,
      'A brief history of time',
      'A Brief History of Time',
    )
    expect(shown.filter((t) => /brief history/i.test(t))).toEqual(['A Brief History of Time'])
    expect(main.children[0]?.hasAttribute(REPEAT)).toBe(false)
    expect(main.children[1]?.hasAttribute(REPEAT)).toBe(true)
  })

  it('drops the book’s title from above a chapter’s own heading', () => {
    const { shown } = page(
      `<div><h1>A Brief History of Time</h1></div><h2>CHAPTER 2</h2><p>Space and Time</p>${body}`,
      'A brief history of time',
      'CHAPTER 2',
    )
    expect(shown[0]).toBe('CHAPTER 2')
  })

  it('leaves a title page, other lines, and everything after the text begins', () => {
    const titlePage = page('<h1>Dune</h1><p>Frank Herbert</p>', 'Dune', 'Title Page')
    expect(titlePage.main.querySelector(`[${REPEAT}]`)).toBeNull()
    const poem = page('<h2>Song</h2><p>Come away</p><p>Come away</p>', 'Poems', 'Song')
    expect(poem.main.querySelector(`[${REPEAT}]`)).toBeNull()
    const works = page('<h1>Works</h1><p>The Hobbit</p><p>Roverandom</p>', 'The Hobbit', 'Works')
    expect(works.main.querySelector(`[${REPEAT}]`)).toBeNull()
    const later = page(`<h2>One</h2>${body}<p>Dune</p>`, 'Dune', 'One')
    expect(later.main.querySelector(`[${REPEAT}]`)).toBeNull()
  })
})
