// OPML import and export, ported from Skuldr. Takes a DOMParser like the feed parser does.

import type { DomParserLike } from '../books/parse/epub.ts'
import { httpUrl } from './text.ts'

export type OpmlEntry = {
  title: string | null
  xmlUrl: string
  htmlUrl: string | null
  tags: string[]
}

/** Parse OPML. Nested folders become tags, as do comma-separated `category` attributes. */
export function parseOpml(xml: string, parser: DomParserLike): OpmlEntry[] {
  const doc = parser.parseFromString(xml, 'application/xml')
  const body = [...doc.getElementsByTagName('body')][0]
  if (doc.getElementsByTagName('parsererror').length || !body)
    throw new Error('That file is not OPML')
  const out: OpmlEntry[] = []
  const seen = new Set<string>()
  const walk = (parent: Element, folders: string[]) => {
    for (const node of [...parent.children].filter((c) => c.nodeName.toLowerCase() === 'outline')) {
      const label = attr(node, 'title') || attr(node, 'text') || null
      const xmlUrl = httpUrl(attr(node, 'xmlUrl'))
      if (xmlUrl && !seen.has(xmlUrl)) {
        seen.add(xmlUrl)
        const categories = (attr(node, 'category') ?? '')
          .split(',')
          .map((c) => c.trim().replace(/^\//, ''))
          .filter(Boolean)
        out.push({
          title: label,
          xmlUrl,
          htmlUrl: httpUrl(attr(node, 'htmlUrl')),
          tags: [...folders, ...categories],
        })
      }
      walk(node, label && !xmlUrl ? [...folders, label] : folders)
    }
  }
  walk(body, [])
  return out
}

/** Attribute text. Browsers decode entities; some parsers leave "&amp;" behind. */
const attr = (el: Element, name: string) => el.getAttribute(name)?.replace(/&amp;/g, '&') ?? null

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Flat OPML with tags in the `category` attribute, which most readers understand. */
export function buildOpml(title: string, entries: OpmlEntry[], now = new Date()): string {
  const lines = entries.map((e) => {
    const name = esc(e.title ?? e.xmlUrl)
    const attrs = [
      `type="rss"`,
      `text="${name}"`,
      `title="${name}"`,
      `xmlUrl="${esc(e.xmlUrl)}"`,
      e.htmlUrl ? `htmlUrl="${esc(e.htmlUrl)}"` : '',
      e.tags.length ? `category="${esc(e.tags.join(','))}"` : '',
    ].filter(Boolean)
    return `    <outline ${attrs.join(' ')}/>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>${esc(title)}</title>
    <dateCreated>${now.toUTCString()}</dateCreated>
  </head>
  <body>
${lines.join('\n')}
  </body>
</opml>
`
}
