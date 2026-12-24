import { lookup } from 'node:dns/promises'
import { checkHostName, isPrivateIp, relayFeed } from '../worker/feed.ts'
import { relaySubstackProfile } from '../worker/substackProfile.ts'

/**
 * The Worker's /proxy routes, run on the user's own machine: by the desktop app, and by the
 * Vite dev server. From here a feed could name something on the home network, so each host is
 * also resolved, and private addresses are refused (SSRF).
 */
async function checkHost(url: URL) {
  checkHostName(url)
  const addrs = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true })
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address)))
    throw new Error('That address is not publicly reachable')
}

/** Answers a /proxy request, or returns null for a path that isn't one of these. */
export async function localRelay(request: Request): Promise<Response | null> {
  const { pathname, searchParams } = new URL(request.url)
  if (pathname !== '/proxy/feed' && pathname !== '/proxy/substack-profile') return null
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 })
  if (pathname === '/proxy/substack-profile')
    return relaySubstackProfile(searchParams.get('handle'))
  return relayFeed(
    {
      url: searchParams.get('url'),
      discover: searchParams.get('discover') === '1',
      etag: request.headers.get('x-etag'),
      lastModified: request.headers.get('x-last-modified'),
    },
    checkHost,
  )
}
