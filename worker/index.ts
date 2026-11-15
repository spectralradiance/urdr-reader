// Cloudflare Worker: serves the built app + hosted library as static assets, plus two small
// routes for things the browser can't fetch itself (CORS):
//   /proxy/feed       any RSS or Atom feed, for the web build's feed reader (see feed.ts)
//   /proxy/gutendex   Gutendex, for on-demand imports later (fixed host, cached)
// Neither is an open proxy. Both are GET only and store nothing about the reader.

import { checkHostName, relayFeed } from './feed.ts'

interface Env {
  ASSETS: Fetcher
}

const UPSTREAMS: Record<string, string> = {
  gutendex: 'https://gutendex.com',
  gutenberg: 'https://www.gutenberg.org',
}

const CACHE_SECONDS = 60 * 60 * 24

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const match = url.pathname.match(/^\/proxy\/([a-z]+)(\/.*)?$/)
    if (!match) return env.ASSETS.fetch(request)
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 })

    if (match[1] === 'feed') {
      return relayFeed(
        {
          url: url.searchParams.get('url'),
          discover: url.searchParams.get('discover') === '1',
          etag: request.headers.get('x-etag'),
          lastModified: request.headers.get('x-last-modified'),
        },
        checkHostName,
      )
    }

    const upstream = UPSTREAMS[match[1]]
    if (!upstream) return new Response('Unknown upstream', { status: 404 })

    const cache = caches.default
    const cacheKey = new Request(url.toString(), { method: 'GET' })
    const cached = await cache.match(cacheKey)
    if (cached) return cached

    const res = await fetch(`${upstream}${match[2] ?? '/'}${url.search}`, {
      headers: { 'User-Agent': 'UrdrReader/0.1 (non-commercial reader; cached proxy)' },
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
    })
    const out = new Response(res.body, res)
    out.headers.set('Cache-Control', `public, max-age=${CACHE_SECONDS}`)
    out.headers.delete('Set-Cookie')
    if (out.ok) ctx.waitUntil(cache.put(cacheKey, out.clone()))
    return out
  },
} satisfies ExportedHandler<Env>
