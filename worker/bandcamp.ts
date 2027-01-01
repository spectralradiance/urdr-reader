import type { BandcampRelease } from '../src/features/music/types.ts'
import { fetchPublic, type HostCheck } from './feed.ts'

/**
 * Reads one Bandcamp album or song page, when the user adds it, for its name, its picture's
 * address and the number Bandcamp's own player needs. Nothing is downloaded or played here.
 */
export async function lookUpBandcamp(address: string | null, checkHost: HostCheck) {
  let url: URL
  try {
    url = new URL(address ?? '')
  } catch {
    return new Response('That isn’t a web address.', { status: 400 })
  }
  if (
    !/(^|\.)bandcamp\.com$/.test(url.hostname) ||
    !/^\/(album|track)\/[^/]+\/?$/.test(url.pathname)
  )
    return new Response(
      'That isn’t a Bandcamp album. The address looks like artist.bandcamp.com/album/name.',
      { status: 400 },
    )
  url.protocol = 'https:'
  url.search = ''
  url.hash = ''
  try {
    const page = await fetchPublic(url, checkHost, { accept: 'text/html' })
    if (page.status >= 400) throw new Error(`Bandcamp answered with HTTP ${page.status}.`)
    const release = parseRelease(page.body, url.href)
    if (!release) throw new Error('That page doesn’t say how to play the album.')
    return Response.json(release)
  } catch (e) {
    return new Response((e as Error).message, { status: 502 })
  }
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' }
const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) =>
    name ? (ENTITIES[name] ?? all) : String.fromCodePoint(parseInt(dec ?? hex, dec ? 10 : 16)),
  )

/** What a page's own <meta> tags say about it, or null if it isn't an album or a song. */
export function parseRelease(html: string, url: string): BandcampRelease | null {
  const meta = (name: string) => {
    const tag = new RegExp(`<meta\\s+(?:name|property)="${name}"\\s+content="([^"]*)"`, 'i')
    const found = tag.exec(html)
    return found ? decode(found[1]) : undefined
  }
  try {
    const { item_type, item_id } = JSON.parse(meta('bc-page-properties') ?? '') as {
      item_type: string
      item_id: number
    }
    const kind = { a: 'album', t: 'track' }[item_type]
    const named = meta('og:title')
    if (!kind || !Number.isSafeInteger(item_id) || !named) return null
    // "Album, by Artist"; either can hold a comma of its own.
    const at = named.lastIndexOf(', by ')
    const image = meta('og:image')
    return {
      id: `${kind}/${item_id}`,
      title: at > 0 ? named.slice(0, at) : named,
      artist: at > 0 ? named.slice(at + 5) : (meta('og:site_name') ?? ''),
      url,
      image: image && /^https:\/\/[\w.-]+\.bcbits\.com\//.test(image) ? image : undefined,
      ...(/public_embeddable(&quot;|"):false/.test(html) && { embeds: false as const }),
    }
  } catch {
    return null
  }
}
