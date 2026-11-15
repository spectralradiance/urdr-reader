// Reads the publications a Substack user shows on their public profile ("Reads"), so the
// app can offer to follow them all. Shared by the Cloudflare Worker and the Vite dev server.
//
// This uses Substack's public profile endpoint, which needs no login but isn't documented,
// so it may change. It only ever fetches substack.com for one handle the reader typed, and
// returns a trimmed list: names, feed addresses and logos, nothing about the person beyond
// their display name.

const USER_AGENT = 'UrdrReader/0.1 (feed reader; +https://github.com/spectralradiance/urdr-reader)'
const TIMEOUT_MS = 15_000
const MAX_BYTES = 2_000_000

export type ProfilePublication = {
  name: string
  /** Where the publication lives: its custom domain, or name.substack.com. */
  siteUrl: string
  feedUrl: string
  logo?: string
}

export type SubstackProfile = {
  name: string
  handle: string
  publications: ProfilePublication[]
  /** Substack says the list was cut short. */
  truncated: boolean
}

export const HANDLE = /^[a-z0-9_][a-z0-9_.-]{0,63}$/i

type RawPublication = {
  name?: unknown
  subdomain?: unknown
  custom_domain?: unknown
  custom_domain_optional?: unknown
  logo_url?: unknown
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const HOST = /^[a-z0-9.-]+\.[a-z]{2,}$/i

/** One subscription entry → a followable publication, or null if it can't be one. */
export function toPublication(raw: RawPublication | undefined): ProfilePublication | null {
  if (!raw) return null
  const subdomain = str(raw.subdomain)
  const custom = str(raw.custom_domain)
  const host =
    custom && HOST.test(custom) && raw.custom_domain_optional !== true
      ? custom.toLowerCase()
      : subdomain && /^[a-z0-9-]+$/i.test(subdomain)
        ? `${subdomain.toLowerCase()}.substack.com`
        : undefined
  if (!host) return null
  const logo = str(raw.logo_url)
  return {
    name: str(raw.name) ?? host,
    siteUrl: `https://${host}/`,
    feedUrl: `https://${host}/feed`,
    logo: logo?.startsWith('https://') ? logo : undefined,
  }
}

export function toProfile(data: unknown, handle: string): SubstackProfile {
  const d = (data ?? {}) as {
    name?: unknown
    handle?: unknown
    subscriptions?: { publication?: RawPublication }[]
    subscriptionsTruncated?: unknown
  }
  const seen = new Set<string>()
  const publications = (Array.isArray(d.subscriptions) ? d.subscriptions : [])
    .map((s) => toPublication(s?.publication))
    .filter((p): p is ProfilePublication => !!p && !seen.has(p.feedUrl) && !!seen.add(p.feedUrl))
  return {
    name: str(d.name) ?? handle,
    handle: str(d.handle) ?? handle,
    publications,
    truncated: d.subscriptionsTruncated === true,
  }
}

export async function relaySubstackProfile(handle: string | null): Promise<Response> {
  if (!handle || !HANDLE.test(handle)) return plain(400, 'That is not a Substack handle')
  let res: Response
  try {
    res = await fetch(
      `https://substack.com/api/v1/user/${encodeURIComponent(handle)}/public_profile`,
      {
        headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    )
  } catch {
    return plain(502, 'Could not reach Substack')
  }
  if (res.status === 404) return plain(404, `No Substack profile called @${handle}`)
  if (!res.ok) return plain(502, `Substack returned HTTP ${res.status}`)
  const text = await res.text()
  if (text.length > MAX_BYTES) return plain(502, 'Substack sent too much data')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return plain(502, 'Substack sent something unexpected')
  }
  return new Response(JSON.stringify(toProfile(data, handle)), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=900',
      'access-control-allow-origin': '*',
    },
  })
}

function plain(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' },
  })
}
