import { lookup } from 'node:dns/promises'
import { lookUpBandcamp } from './bandcamp.ts'
import { checkHostName, fetchPublic, isPrivateIp, relayFeed } from '../worker/feed.ts'
import { relaySubstackProfile } from '../worker/substackProfile.ts'

/**
 * The Worker's /proxy routes, and ones for Bandcamp and podcasts' transcripts, run on the user's own machine: by the desktop app, and by the
 * Vite dev server. From here a feed could name something on the home network, so each host is
 * also resolved, and private addresses are refused (SSRF).
 */
export async function checkHost(url: URL) {
  checkHostName(url)
  const addrs = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true })
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address)))
    throw new Error('That address is not publicly reachable')
}

/** Answers a /proxy request, or returns null for a path that isn't one of these. */
export async function localRelay(request: Request): Promise<Response | null> {
  const { pathname, searchParams } = new URL(request.url)
  if (
    !['/proxy/feed', '/proxy/substack-profile', '/proxy/bandcamp', '/proxy/transcript'].includes(
      pathname,
    )
  )
    return null
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 })
  if (pathname === '/proxy/bandcamp') return lookUpBandcamp(searchParams.get('url'), checkHost)
  if (pathname === '/proxy/transcript') return transcript(searchParams.get('url'))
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

/** A transcript a podcast's feed names. Always given as plain text, whatever it's said to be. */
async function transcript(address: string | null): Promise<Response> {
  try {
    const { status, body } = await fetchPublic(new URL(address ?? ''), checkHost, {
      accept: 'text/vtt, application/x-subrip, application/json, text/html;q=0.8, */*;q=0.5',
    })
    if (status >= 400) return new Response(`The show returned HTTP ${status}`, { status: 502 })
    return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
  } catch (e) {
    return new Response((e as Error).message, { status: 502 })
  }
}
