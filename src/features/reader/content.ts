import { bookUrl } from '../../books/hosted.ts'
import { DOMPurify } from '../../lib/sanitize.ts'

/**
 * Sanitize chapter HTML and point relative image paths at the book's images: the hosted
 * folder, or (for an imported book) the object URLs in `images`. Done after sanitizing, so
 * only paths the parser wrote are rewritten.
 */
export function prepareChapter(
  bookId: string,
  html: string,
  images?: Record<string, string> | null,
): string {
  const clean = DOMPurify.sanitize(html, { ADD_ATTR: ['target'] })
  return clean.replace(/(<img\b[^>]*\bsrc=")images\/([^"]+)/g, (_, pre: string, name: string) => {
    const url = images ? images[decodeURIComponent(name)] : bookUrl(bookId, `images/${name}`)
    return `${pre}${url ?? ''}`
  })
}
