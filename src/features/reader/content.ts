import { bookUrl } from '../../books/hosted.ts'
import { DOMPurify } from '../../lib/sanitize.ts'
import { markRepeatedTitles } from './titles.ts'

/**
 * Sanitize chapter HTML and point relative image paths at the book's images: the hosted
 * folder, or (for an imported book) the object URLs in `images`. Done after sanitizing, so
 * only paths the parser wrote are rewritten. Titles the book repeats are marked to be hidden.
 */
export function prepareChapter(
  bookId: string,
  html: string,
  titles: { book: string; chapter: string },
  images?: Record<string, string> | null,
): string {
  const clean = DOMPurify.sanitize(html, { ADD_ATTR: ['target'] })
  // A document of its own, so nothing in it loads yet.
  const page = document.implementation.createHTMLDocument('').body
  page.innerHTML = clean
  markRepeatedTitles(page, titles.book, titles.chapter)
  return page.innerHTML.replace(
    /(<img\b[^>]*\bsrc=")images\/([^"]+)/g,
    (_, pre: string, name: string) => {
      const url = images ? images[decodeURIComponent(name)] : bookUrl(bookId, `images/${name}`)
      return `${pre}${url ?? ''}`
    },
  )
}
