import { bookUrl } from '../../books/hosted.ts'
import { DOMPurify } from '../../lib/sanitize.ts'

/** Sanitize chapter HTML and point relative image paths at the hosted book folder. */
export function prepareChapter(bookId: string, html: string): string {
  const clean = DOMPurify.sanitize(html, { ADD_ATTR: ['target'] })
  return clean.replace(/(<img\b[^>]*\bsrc=")images\//g, `$1${bookUrl(bookId, 'images/')}`)
}
