import { DOMPurify } from '../lib/sanitize.ts'
import { httpUrl } from './text.ts'

/**
 * Newsletter furniture that makes no sense inside a reader: subscribe and share buttons,
 * "expand image" icons, comment prompts. Mostly Substack's class names.
 */
const CLUTTER = [
  '.subscription-widget-wrap',
  '.subscription-widget',
  '.button-wrapper',
  '.captioned-button-wrap',
  '.share-dialog',
  '.image-link-expand',
  '.post-ufi',
  '.footer',
  'form',
  'button',
  'input',
  'svg',
].join(',')

/**
 * Feed HTML → safe HTML for the article view. Relative links and images resolve against the
 * article's own URL, inline styles and scripts go, images load lazily.
 */
export function prepareArticle(html: string, baseUrl: string | undefined): string {
  const body = DOMPurify.sanitize(html, {
    RETURN_DOM: true,
    ADD_ATTR: ['target'],
    FORBID_TAGS: ['style', 'iframe', 'object', 'embed'],
    // Classes are kept for now to find clutter, then dropped below. Ids stay for footnotes.
    FORBID_ATTR: ['style', 'width', 'height'],
  }) as HTMLElement
  for (const el of body.querySelectorAll(CLUTTER)) el.remove()

  for (const a of body.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') ?? ''
    if (href.startsWith('#')) continue
    const abs = httpUrl(href, baseUrl)
    if (abs) {
      a.setAttribute('href', abs)
      a.setAttribute('target', '_blank')
      a.setAttribute('rel', 'noreferrer')
    } else a.removeAttribute('href')
  }
  for (const img of body.querySelectorAll('img')) {
    const src = httpUrl(img.getAttribute('src'), baseUrl)
    if (!src) {
      img.remove()
      continue
    }
    img.setAttribute('src', src)
    img.setAttribute('loading', 'lazy')
    img.removeAttribute('srcset')
    img.removeAttribute('sizes')
  }
  // <picture> sources would override the cleaned <img> src.
  for (const source of body.querySelectorAll('picture source')) source.remove()
  for (const el of body.querySelectorAll('[class]')) el.removeAttribute('class')
  // A link wrapping only an image just opens the image file; unwrap it.
  for (const a of body.querySelectorAll('a')) {
    if (a.textContent?.trim() === '' && a.querySelector('img')) a.replaceWith(...a.childNodes)
  }
  return body.innerHTML
}
