// RSS 2.0, RSS 1.0 (RDF) and Atom → one shape. Environment-agnostic: callers pass a
// DOMParser (the browser's, or linkedom's in tests), like the EPUB parser.

import type { DomParserLike } from '../books/parse/epub.ts'
import { firstImage, httpUrl, toPlainText } from './text.ts'

export type ParsedItem = {
  guid: string
  url: string | null
  title: string | null
  author: string | null
  /** Plain-text summary for lists. */
  summary: string | null
  /** The article's HTML as the feed carries it (unsanitized). */
  contentHtml: string | null
  /** Whether `contentHtml` looks like the whole article rather than an excerpt. */
  fullText: boolean
  image: string | null
  /** An episode's recording. */
  audio: { url: string; seconds?: number } | null
  transcripts: { url: string; type: string }[]
  categories: string[]
  publishedAt: number
}

export type ParsedFeed = {
  title: string | null
  siteUrl: string | null
  description: string | null
  icon: string | null
  items: ParsedItem[]
}

const MAX_ITEMS = 100
/** People go back to old episodes more than to old news. */
const MAX_EPISODES = 2000

/** RSS writes an author as "mail@example.com (Name)": only the name is wanted. */
const nameOf = (author: string | null) =>
  author && (/^\S+@\S+\s+\((.+)\)$/.exec(author)?.[1] ?? (/^\S+@\S+$/.test(author) ? null : author))

export function parseFeed(xml: string, parser: DomParserLike, feedUrl: string): ParsedFeed {
  let doc = parser.parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) {
    // Many feeds contain bare "&" (e.g. in URLs), which strict XML rejects.
    const fixed = xml.replace(/&(?!#\d+;|#x[0-9a-f]+;|[a-z][a-z0-9]*;)/gi, '&amp;')
    doc = parser.parseFromString(fixed, 'application/xml')
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Could not read that feed')
  }
  const root = doc.documentElement
  if (!root) throw new Error('Could not read that feed')
  return root.nodeName.toLowerCase() === 'feed' ? parseAtom(root, feedUrl) : parseRss(doc, feedUrl)
}

// ---- RSS ---------------------------------------------------------------------------------

function parseRss(doc: Document, feedUrl: string): ParsedFeed {
  const channel = doc.getElementsByTagName('channel')[0]
  if (!channel) throw new Error('That feed has no channel')
  const siteUrl = httpUrl(text(child(channel, 'link')), feedUrl)
  const image = child(channel, 'image')
  const all = [...doc.getElementsByTagName('item')]
  const items = all.slice(0, all.slice(0, 10).some(recordingOf) ? MAX_EPISODES : MAX_ITEMS)
  return {
    title: toPlainText(text(child(channel, 'title')), 200),
    siteUrl,
    description: toPlainText(text(child(channel, 'description')), 400),
    icon:
      httpUrl(text(image && child(image, 'url')), feedUrl) ??
      httpUrl(child(channel, 'itunes:image')?.getAttribute('href'), feedUrl),
    items: items.flatMap((item) => {
      const base = siteUrl ?? feedUrl
      const url =
        httpUrl(text(child(item, 'link')), base) ??
        httpUrl(
          child(item, 'guid')?.getAttribute('isPermaLink') !== 'false'
            ? text(child(item, 'guid'))
            : null,
        )
      const guid = text(child(item, 'guid')) || url || text(child(item, 'title'))
      if (!guid) return []
      const description = text(child(item, 'description'))
      const encoded = text(child(item, 'content:encoded'))
      const contentHtml = encoded || description
      const enclosure = child(item, 'enclosure')
      const enclosureImage = enclosure?.getAttribute('type')?.startsWith('image/')
        ? httpUrl(enclosure.getAttribute('url'))
        : null
      return [
        {
          guid,
          url,
          title: toPlainText(text(child(item, 'title')), 300),
          author: nameOf(
            toPlainText(text(child(item, 'dc:creator') ?? child(item, 'author')), 200),
          ),
          audio: recordingOf(item),
          transcripts: transcriptsOf(item),
          summary: summaryOf(description, encoded),
          contentHtml,
          fullText: looksFull(encoded, description),
          image:
            mediaImage(item) ??
            enclosureImage ??
            httpUrl(child(item, 'itunes:image')?.getAttribute('href')) ??
            firstImage(contentHtml),
          categories: categories(item),
          publishedAt: date(text(child(item, 'pubDate') ?? child(item, 'dc:date'))),
        },
      ]
    }),
  }
}

// ---- Atom --------------------------------------------------------------------------------

function parseAtom(feed: Element, feedUrl: string): ParsedFeed {
  const siteUrl = atomLink(feed, feedUrl)
  const entries = children(feed, 'entry').slice(0, MAX_ITEMS)
  return {
    title: toPlainText(atomText(child(feed, 'title')), 200),
    siteUrl,
    description: toPlainText(atomText(child(feed, 'subtitle')), 400),
    icon: httpUrl(text(child(feed, 'icon') ?? child(feed, 'logo')), feedUrl),
    items: entries.flatMap((entry) => {
      const url = atomLink(entry, siteUrl ?? feedUrl)
      const guid = text(child(entry, 'id')) || url || text(child(entry, 'title'))
      if (!guid) return []
      const content = atomText(child(entry, 'content'))
      const summary = atomText(child(entry, 'summary'))
      const author = child(entry, 'author') ?? child(feed, 'author')
      return [
        {
          guid,
          url,
          title: toPlainText(atomText(child(entry, 'title')), 300),
          author: toPlainText(text(author && child(author, 'name')), 200),
          summary: summaryOf(summary, content),
          contentHtml: content || summary,
          fullText: looksFull(content, summary),
          image: mediaImage(entry) ?? firstImage(content || summary),
          audio: linkedRecording(entry),
          transcripts: [],
          categories: categories(entry),
          publishedAt: date(text(child(entry, 'published') ?? child(entry, 'updated'))),
        },
      ]
    }),
  }
}

function atomLink(el: Element, base: string): string | null {
  const links = children(el, 'link')
  const alt = links.find((l) => (l.getAttribute('rel') ?? 'alternate') === 'alternate') ?? links[0]
  return httpUrl(alt?.getAttribute('href'), base)
}

/** Atom text constructs: text, html (escaped) or xhtml (inline markup in a div). */
function atomText(el: Element | undefined): string | null {
  if (!el) return null
  if (el.getAttribute('type') === 'xhtml') {
    const div = [...el.children].find((c) => c.localName === 'div') ?? el
    return div.innerHTML.trim() || null
  }
  return text(el)
}

// ---- Podcasts ----------------------------------------------------------------------------

const AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)(\?|$)/i
/** A page that's secure may only play what's sent securely; hosts of podcasts all can. */
const secure = (url: string) => url.replace(/^http:/i, 'https:')

function recordingOf(item: Element): ParsedItem['audio'] {
  for (const e of children(item, 'enclosure')) {
    const url = httpUrl(e.getAttribute('url'))
    const type = e.getAttribute('type') ?? ''
    if (!url || !(type.startsWith('audio/') || (!/^(image|video)\//.test(type) && AUDIO.test(url))))
      continue
    // "3178", "58:28" or "01:45:26".
    const length = (text(child(item, 'itunes:duration')) ?? '')
      .split(':')
      .reduce((sum, part) => sum * 60 + Number(part), 0)
    return { url: secure(url), ...(length > 0 && { seconds: Math.round(length) }) }
  }
  return null
}

function linkedRecording(entry: Element): ParsedItem['audio'] {
  const link = children(entry, 'link').find(
    (l) => l.getAttribute('rel') === 'enclosure' && l.getAttribute('type')?.startsWith('audio/'),
  )
  const url = httpUrl(link?.getAttribute('href'))
  return url ? { url: secure(url) } : null
}

/** What the show itself wrote down, as the Podcast Namespace has it. */
const transcriptsOf = (item: Element): ParsedItem['transcripts'] =>
  children(item, 'podcast:transcript').flatMap((t) => {
    const url = httpUrl(t.getAttribute('url'))
    return url ? [{ url: secure(url), type: t.getAttribute('type') ?? '' }] : []
  })

// ---- Shared ------------------------------------------------------------------------------

/** Children by qualified name ("dc:creator" etc.), which works in browsers and linkedom alike. */
function children(el: Element, name: string): Element[] {
  const wanted = name.toLowerCase()
  return [...el.children].filter((c) => c.nodeName.toLowerCase() === wanted)
}

function child(el: Element, name: string): Element | undefined {
  return children(el, name)[0]
}

function text(el: Element | undefined | null): string | null {
  const t = el?.textContent?.trim()
  return t || null
}

function mediaImage(el: Element): string | null {
  const group = child(el, 'media:group')
  for (const scope of group ? [el, group] : [el]) {
    const thumb = child(scope, 'media:thumbnail')?.getAttribute('url')
    if (thumb) return httpUrl(thumb)
    const content = child(scope, 'media:content')
    if (
      content &&
      (content.getAttribute('medium') === 'image' ||
        content.getAttribute('type')?.startsWith('image/'))
    )
      return httpUrl(content.getAttribute('url'))
  }
  return null
}

function categories(el: Element): string[] {
  const out = new Set<string>()
  for (const c of children(el, 'category')) {
    const value = toPlainText(c.getAttribute('label') ?? c.getAttribute('term') ?? text(c), 100)
    if (value) out.add(value)
  }
  return [...out].slice(0, 30)
}

function date(raw: string | null): number {
  const t = raw ? Date.parse(raw) : Number.NaN
  return Number.isNaN(t) ? Date.now() : t
}

const plain = (html: string | null) => toPlainText(html, Number.MAX_SAFE_INTEGER) ?? ''

/** The feed's summary, unless it's empty or just punctuation ("..."); then the content's start. */
function summaryOf(summary: string | null, content: string | null): string | null {
  const s = toPlainText(summary)
  return s && /[\p{L}\p{N}]/u.test(s) ? s : toPlainText(content)
}

const READ_MORE =
  /(read more|continue reading|read the rest|keep reading|read the full|\[(…|\.\.\.)\])\W*$/i
const PAYWALL = /(keep reading with a \d+-day free trial|this post is for paid subscribers)/i

/**
 * Whether the feed carries the whole article. `content` is the separate full-content field
 * (RSS content:encoded, Atom content); `summary` is the description or summary. Feeds that
 * only carry an excerpt end in a "read more" link or a paywall line, or barely add to the
 * summary. With no separate content, only a long summary counts. Extraction comes later.
 */
export function looksFull(content: string | null, summary: string | null): boolean {
  const body = plain(content ?? summary)
  if (!body || READ_MORE.test(body) || PAYWALL.test(body)) return false
  if (!content || content === summary) return body.length >= 1200
  return body.length > plain(summary).length * 1.5 + 100
}
