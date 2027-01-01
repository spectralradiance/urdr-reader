import { shortTitle } from '../../lib/format.ts'

/** Marks a title that's only a repeat. index.css hides it, but it keeps its place in the page. */
export const REPEAT = 'data-repeat'

const HEADING = /^h[1-6]$/i
const BLOCK = /^(h[1-6]|p|div|section|header|article|hgroup|center)$/i
/** Where a chapter's opening ends: real text, a list, a table. */
const TEXT_LENGTH = 160
const MAX_LINES = 12

const key = (text: string | null | undefined) =>
  (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** The lines a chapter opens with: its headings and short paragraphs, before the text begins. */
function openingLines(content: Element): Element[] {
  const lines: Element[] = []
  const walk = (el: Element): boolean => {
    for (const child of el.children) {
      const text = child.textContent?.trim() ?? ''
      if (!text) continue
      if (!BLOCK.test(child.localName)) return false
      if ([...child.children].some((c) => BLOCK.test(c.localName))) {
        if (!walk(child)) return false
      } else {
        if (text.length > TEXT_LENGTH || lines.length === MAX_LINES) return false
        lines.push(child)
      }
    }
    return true
  }
  walk(content)
  return lines
}

const namesOf = (bookTitle: string) =>
  new Set([bookTitle, shortTitle(bookTitle), bookTitle.split(':')[0]].map(key))

/** Whether a text opens with its own title. One that doesn't needs it put above. */
export function opensWithTitle(content: Element, title: string): boolean {
  const names = namesOf(title)
  return openingLines(content).some((el) => names.has(key(el.textContent)))
}

/**
 * Many ebooks open with the book's title several times over, or put it above every chapter.
 * Keeps one, and none above the chapter's own heading. Repeats are marked, not taken
 * out: quotes and reading positions count the page's blocks and letters.
 */
export function markRepeatedTitles(content: Element, bookTitle: string, chapterTitle: string) {
  const lines = openingLines(content).map((el) => ({ el, key: key(el.textContent) }))
  const book = namesOf(bookTitle)
  const chapter = key(chapterTitle)
  const mark = (repeats: { el: Element }[]) => {
    for (const { el } of repeats) {
      // The wrapper too, when the title is all it holds.
      let out = el
      while (
        out.parentElement &&
        out.parentElement !== content &&
        key(out.parentElement.textContent) === key(el.textContent)
      )
        out = out.parentElement
      if (!out.querySelector('img, svg')) out.setAttribute(REPEAT, '')
    }
  }
  const keepOne = (same: { el: Element }[]) => {
    const kept = same.find(({ el }) => HEADING.test(el.localName)) ?? same[0]
    mark(same.filter((l) => l !== kept))
  }

  const chapterLines = chapter && !book.has(chapter) ? lines.filter((l) => l.key === chapter) : []
  const bookLines = lines.filter((l) => l.key && book.has(l.key))
  keepOne(chapterLines)
  // Below the heading it's no running title: a list of the author's works, say.
  if (chapterLines.length)
    mark(bookLines.filter((l) => lines.indexOf(l) < lines.indexOf(chapterLines[0]!)))
  else keepOne(bookLines)
}
