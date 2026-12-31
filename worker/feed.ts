// Fetches an RSS or Atom feed for the web build, which can't read most feeds itself because
// sites don't send CORS headers. Desktop and mobile builds fetch feeds directly instead.
// Shared by the Cloudflare Worker and the Vite dev server so both behave the same.
//
// It stores nothing and is not an open proxy: GET only, http(s) only, public hosts only,
// size and time limits, and it only ever returns a body that is an RSS or Atom feed. With
// `discover=1`, an HTML page is searched for its feed (<link rel="alternate"> or common
// paths), and that feed is returned instead.

/** Podcasts with a thousand episodes and their notes come to several megabytes. */
const MAX_BYTES = 25_000_000
const TIMEOUT_MS = 20_000
const MAX_REDIRECTS = 5
const USER_AGENT = 'UrdrReader/0.1 (feed reader; +https://github.com/spectralradiance/urdr-reader)'
const FEED_ACCEPT = 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5'
const GUESSES = ['/feed', '/rss', '/feed.xml', '/atom.xml', '/rss.xml', '/index.xml']

/** Throws if the host must not be fetched (private, local, or otherwise unreachable). */
export type HostCheck = (url: URL) => Promise<void> | void

export type RelayRequest = {
  url: string | null
  discover?: boolean
  etag?: string | null
  lastModified?: string | null
}

export async function relayFeed(req: RelayRequest, checkHost: HostCheck): Promise<Response> {
  let start: URL
  try {
    start = new URL(req.url ?? '')
  } catch {
    return plain(400, 'Missing or invalid ?url=')
  }
  if (req.discover && /(^|\.)spotify\.com$/.test(start.hostname))
    return plain(
      422,
      'Spotify doesn’t say where a show’s feed is. Paste the show’s own site or its Apple Podcasts link instead.',
    )
  if (req.discover) {
    try {
      start = (await showFeed(start, checkHost)) ?? start
    } catch (err) {
      return plain(502, (err as Error).message)
    }
  }

  let first: Fetched
  try {
    first = await fetchPublic(start, checkHost, {
      accept: req.discover ? `${FEED_ACCEPT}, text/html;q=0.8` : FEED_ACCEPT,
      ...(req.etag ? { 'if-none-match': req.etag } : {}),
      ...(req.lastModified ? { 'if-modified-since': req.lastModified } : {}),
    })
  } catch (err) {
    return plain(502, (err as Error).message)
  }
  if (first.status === 304) return new Response(null, { status: 304, headers: cors(first) })
  if (first.status >= 400) return plain(502, `The site returned HTTP ${first.status}`)
  if (looksLikeFeed(first.body)) return feedResponse(first)
  if (!req.discover) return plain(422, 'That address is not an RSS or Atom feed')

  for (const candidate of feedLinks(first.body, first.url)) {
    try {
      const found = await fetchPublic(candidate, checkHost, { accept: FEED_ACCEPT })
      if (found.status < 400 && looksLikeFeed(found.body)) return feedResponse(found)
    } catch {
      // try the next candidate
    }
  }
  return plain(422, 'No RSS or Atom feed found at that address')
}

/** The feed behind a show's page on Apple Podcasts, which Apple's directory gives for its number. */
async function showFeed(page: URL, checkHost: HostCheck): Promise<URL | null> {
  if (!/^(podcasts|itunes)\.apple\.com$/.test(page.hostname)) return null
  const id = /\/id(\d+)/.exec(page.pathname)?.[1]
  if (!id) return null
  const found = await fetchPublic(
    new URL(`https://itunes.apple.com/lookup?entity=podcast&id=${id}`),
    checkHost,
    { accept: 'application/json' },
  )
  const { results } = JSON.parse(found.body) as { results?: { feedUrl?: string }[] }
  const feed = results?.find((r) => r.feedUrl)?.feedUrl
  if (!feed) throw new Error('Apple Podcasts gives no feed for that show')
  return new URL(feed)
}

type Fetched = { status: number; url: URL; headers: Headers; body: string }

export async function fetchPublic(
  start: URL,
  checkHost: HostCheck,
  headers: Record<string, string>,
): Promise<Fetched> {
  let url = start
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      throw new Error('Only http(s) addresses are allowed')
    if (url.username || url.password) throw new Error('Addresses with credentials are not allowed')
    await checkHost(url)
    let res: Response
    try {
      res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': USER_AGENT, ...headers },
      })
    } catch {
      throw new Error('Could not reach that site')
    }
    const location = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && location) {
      url = new URL(location, url)
      continue
    }
    return { status: res.status, url, headers: res.headers, body: await readCapped(res) }
  }
  throw new Error('Too many redirects')
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return ''
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES)
    throw new Error('Response too large')
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let total = 0
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BYTES) {
      await reader.cancel()
      throw new Error('Response too large')
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

export function looksLikeFeed(body: string): boolean {
  const head = body.slice(0, 3000).toLowerCase()
  return /<(rss|feed|rdf:rdf)[\s>]/.test(head) && !/<html[\s>]/.test(head.slice(0, 500))
}

/** Feed URLs an HTML page advertises, then the usual paths, in the order to try them. */
export function feedLinks(html: string, base: URL): URL[] {
  const out: URL[] = []
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = tag.match(/\brel=["']([^"']+)["']/i)?.[1] ?? ''
    const type = tag.match(/\btype=["']([^"']+)["']/i)?.[1] ?? ''
    const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1]
    if (href && /\balternate\b/i.test(rel) && /(rss|atom)\+xml/i.test(type)) {
      try {
        out.push(new URL(href.replace(/&amp;/g, '&'), base))
      } catch {
        // ignore a malformed href
      }
    }
  }
  for (const path of GUESSES) out.push(new URL(path, base))
  const seen = new Set<string>()
  return out.filter((u) => !seen.has(u.href) && seen.add(u.href)).slice(0, 10)
}

function feedResponse(f: Fetched): Response {
  const headers = cors(f)
  headers.set('content-type', 'application/xml; charset=utf-8')
  headers.set('cache-control', 'no-store')
  headers.set('x-feed-url', f.url.href)
  return new Response(f.body, { headers })
}

function cors(f: Fetched): Headers {
  const headers = new Headers({
    'access-control-allow-origin': '*',
    'access-control-expose-headers': 'x-feed-url, x-etag, x-last-modified',
  })
  // Renamed so caches between here and the app don't act on them; the app sends them back.
  const etag = f.headers.get('etag')
  const lastModified = f.headers.get('last-modified')
  if (etag) headers.set('x-etag', etag)
  if (lastModified) headers.set('x-last-modified', lastModified)
  return headers
}

function plain(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' },
  })
}

// ---- Host checks -------------------------------------------------------------------------

function isPrivateV4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

/** True for loopback, private, link-local, multicast and unspecified addresses. */
export function isPrivateIp(ip: string): boolean {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return isPrivateV4(ip)
  const lower = ip.toLowerCase()
  if (lower.startsWith('::ffff:')) return isPrivateIp(lower.slice(7))
  return (
    lower === '::' ||
    lower === '::1' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80') ||
    lower.startsWith('ff')
  )
}

/**
 * The check that needs no DNS: refuses local names and literal private IPs. Enough on
 * Cloudflare, whose Workers can't reach private networks anyway. The dev server, which runs
 * on your machine, adds a DNS lookup on top (vite.config.ts).
 */
export function checkHostName(url: URL): void {
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (!host.includes('.') && !host.includes(':')) ||
    isPrivateIp(host)
  )
    throw new Error('That address is not publicly reachable')
}
