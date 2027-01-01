import type { GetJson } from '../../fylgja/sources/http.ts'
import { DAY } from '../../fylgja/sources/http.ts'
import { API, askMusicBrainz, type MbReleaseGroup } from '../../fylgja/sources/musicBrainz.ts'
import { nameKey, sameTitle, titleKeys } from './merge.ts'
import type { BandcampRelease } from './types.ts'

/** Reads an album's page on Bandcamp for what its player needs. */
export async function lookUpRelease(
  address: string,
  signal?: AbortSignal,
): Promise<BandcampRelease> {
  const wanted = /^https?:\/\//i.test(address) ? address : `https://${address}`
  const response = await fetch(`/proxy/bandcamp?url=${encodeURIComponent(wanted)}`, { signal })
  if (!response.ok) throw new Error(await response.text())
  return (await response.json()) as BandcampRelease
}

interface Linked {
  relations?: { ended?: boolean; url?: { resource: string } }[]
}

const quoted = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`

/** Its links to Bandcamp, each once, to an album's page or to an artist's. */
export function bandcampLinks(linked: readonly Linked[], to: 'album' | 'artist'): string[] {
  const found = linked.flatMap((l) =>
    (l.relations ?? []).flatMap((r) => {
      if (r.ended || !r.url || !URL.canParse(r.url.resource)) return []
      const { hostname, pathname } = new URL(r.url.resource)
      if (!hostname.endsWith('.bandcamp.com')) return []
      if (to === 'artist') return `https://${hostname}`
      return /^\/album\/[^/]+\/?$/.test(pathname) ? `https://${hostname}${pathname}` : []
    }),
  )
  return [...new Set(found)]
}

/** What Bandcamp makes of an album's name for its address, unless the artist chose another. */
export const slug = (title: string) =>
  title
    .normalize('NFD')
    .replace(/[\p{M}'’]/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/**
 * An album's page on Bandcamp, or null when it isn't known. It's looked for where it would usually
 * be; otherwise MusicBrainz says where it is, or where the artist's own pages are. Bandcamp asks
 * programs not to use its search. One that can be played here is preferred to one that can't.
 * Only the album's and
 * the artist's names are sent, and only when the user asks for this album.
 */
export async function findBandcamp(
  { title, artist }: { title: string; artist: string },
  signal?: AbortSignal,
  ask: GetJson = askMusicBrainz,
  lookUp = lookUpRelease,
): Promise<BandcampRelease | null> {
  const get = <T>(path: string, params: Record<string, string>) =>
    ask<T>(`${API}/${path}?${new URLSearchParams({ ...params, fmt: 'json' })}`, {
      ttlMs: DAY,
      signal,
    })
  const wanted = titleKeys(title)
  // Without "(EP)", "[Remastered]" and the like, which neither may have.
  const plain = title.replace(/[([{].*?[)\]}]/g, ' ').trim() || title
  /** This album, but on a page whose artist lets it be played only there. */
  let refused: BandcampRelease | null = null
  /** The first of these pages that is there, is this album and can be played here. */
  const firstOf = async (pages: string[], by?: string) => {
    for (const page of pages) {
      try {
        const release = await lookUp(page, signal)
        if (
          sameTitle(titleKeys(release.title), wanted) &&
          (!by || nameKey(release.artist) === nameKey(by))
        ) {
          if (release.embeds !== false) return release
          refused ??= release
        }
      } catch (e) {
        if (signal?.aborted) throw e
        // Taken down, or never there: perhaps the next.
      }
    }
    return null
  }

  // Most artists' pages are under their own name.
  const own = slug(artist).replaceAll('-', '')
  if (own && slug(plain)) {
    const guessed = await firstOf([`https://${own}.bandcamp.com/album/${slug(plain)}`], artist)
    if (guessed) return guessed
  }

  const elsewhere = async () => {
    const found = await get<{ 'release-groups'?: MbReleaseGroup[] }>('release-group/', {
      query: `releasegroup:${quoted(plain)} AND artist:${quoted(artist)}`,
      limit: '10',
    })
    const group = found['release-groups']?.find((g) => {
      const credits = g['artist-credit'] ?? []
      const names = [
        credits.map((c) => c.name + (c.joinphrase ?? '')).join(''),
        ...credits.flatMap((c) => [c.name, c.artist.name]),
      ]
      return (
        sameTitle(titleKeys(g.title), wanted) && names.some((n) => nameKey(n) === nameKey(artist))
      )
    })
    if (!group) return null

    const { releases = [] } = await get<{ releases?: Linked[] }>('release', {
      'release-group': group.id,
      inc: 'url-rels',
      limit: '100',
    })
    const known = await firstOf(bandcampLinks(releases, 'album').slice(0, 3))
    if (known) return known

    const [credit, ...others] = group['artist-credit'] ?? []
    if (!credit || others.length || !slug(plain)) return null
    const page = await get<Linked>(`artist/${credit.artist.id}`, { inc: 'url-rels' })
    return firstOf(
      bandcampLinks([page], 'artist')
        .slice(0, 2)
        .map((site) => `${site}/album/${slug(plain)}`),
    )
  }
  try {
    return (await elsewhere()) ?? refused
  } catch (e) {
    if (refused && !signal?.aborted) return refused
    throw e
  }
}
