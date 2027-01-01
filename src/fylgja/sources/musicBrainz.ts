import { DAY, createFetcher, defaultCache, type GetJson } from './http.ts'
import type { Provider, ResultDetails, SearchResult } from './provider.ts'

/**
 * Albums from MusicBrainz (https://musicbrainz.org/doc/MusicBrainz_API), covers from the
 * Cover Art Archive. No key needed. A saved album is a MusicBrainz *release group* (every
 * edition of one album), identified by its MBID.
 *
 * MusicBrainz allows about one request per second per IP and answers 503 when busy; the
 * fetcher spaces requests and retries. It also asks for a User-Agent naming the app, which
 * browsers don't let a page set; an installed build should send
 * "fylgja-library/<version> (https://github.com/spectralradiance/fylgja-library)".
 */
export const API = 'https://musicbrainz.org/ws/2'

interface ArtistCredit {
  name: string
  joinphrase?: string
  artist: { id: string; name: string }
}

/** A release group as search and lookup return it, limited to the fields used here. */
export interface MbReleaseGroup {
  id: string
  title: string
  'first-release-date'?: string
  'primary-type'?: string
  'secondary-types'?: string[]
  'artist-credit'?: ArtistCredit[]
  /** Search relevance, 0 to 100. */
  score?: number
  genres?: { name: string; count?: number }[]
  tags?: { name: string; count?: number }[]
}

const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The front cover, served by the Cover Art Archive; 404s when there's none. */
export const coverUrl = (mbid: string) =>
  `https://coverartarchive.org/release-group/${mbid}/front-250`

/**
 * Search hits worth showing, best first: albums and EPs, not singles or other kinds; at an
 * equal score a plain album comes before a live, remix or compilation one.
 */
export function rankAlbums(groups: MbReleaseGroup[]): MbReleaseGroup[] {
  const extra = (g: MbReleaseGroup) =>
    (g['primary-type'] === 'Album' ? 0 : 1) + (g['secondary-types']?.length ? 2 : 0)
  return groups
    .filter((g) => g['primary-type'] === 'Album' || g['primary-type'] === 'EP')
    .map((g, i) => ({ g, i }))
    .toSorted((a, b) => (b.g.score ?? 0) - (a.g.score ?? 0) || extra(a.g) - extra(b.g) || a.i - b.i)
    .map(({ g }) => g)
}

function year(date: string | undefined) {
  const y = Number(date?.slice(0, 4))
  return Number.isInteger(y) && y > 0 ? y : undefined
}

function byline(credits: ArtistCredit[] = []) {
  return credits.map((c) => c.name + (c.joinphrase ?? '')).join('') || undefined
}

function toResult(g: MbReleaseGroup): SearchResult {
  const kind = [g['primary-type'], ...(g['secondary-types'] ?? [])].filter(Boolean)
  // Only albums need no label; "EP" or "Album + Live" is worth showing.
  const label = kind.length === 1 && kind[0] === 'Album' ? undefined : kind.join(' + ')
  return {
    sourceId: g.id,
    type: 'album',
    title: g.title || 'Untitled',
    year: year(g['first-release-date']),
    coverUrl: coverUrl(g.id),
    byline: [byline(g['artist-credit']), label].filter(Boolean).join(' · ') || undefined,
  }
}

export function toDetails(g: MbReleaseGroup): ResultDetails {
  // Genres are curated; tags are free text, so only well-supported ones count.
  const subjects = [
    ...(g.genres ?? []).map((t) => t.name),
    ...(g.tags ?? []).filter((t) => (t.count ?? 0) >= 2).map((t) => t.name),
  ]
  const seen = new Set<string>()
  return {
    ...toResult(g),
    byline: byline(g['artist-credit']),
    externalIds: { musicBrainz: g.id },
    credits: (g['artist-credit'] ?? [])
      .filter((c) => !seen.has(c.artist.id) && seen.add(c.artist.id))
      .map((c) => ({
        name: c.artist.name,
        role: 'artist',
        externalIds: { musicBrainz: c.artist.id },
      })),
    subjects: [...new Set(subjects)].slice(0, 30),
  }
}

export function createMusicBrainz(getJson: GetJson): Provider {
  return {
    id: 'musicbrainz',
    name: 'MusicBrainz',
    attribution: 'Music data from MusicBrainz, covers from the Cover Art Archive',
    homepage: 'https://musicbrainz.org',
    type: 'album',
    idsFor: (sourceId) => ({ musicBrainz: sourceId }),

    async search(q, signal) {
      // dismax takes plain words and matches them against titles and artists, so the user's
      // text is never read as query syntax. It can't filter by type, so that's done here.
      const params = new URLSearchParams({
        query: q.trim(),
        dismax: 'true',
        limit: '40',
        fmt: 'json',
      })
      const body = await getJson<{ 'release-groups'?: MbReleaseGroup[] }>(
        `${API}/release-group/?${params}`,
        { ttlMs: DAY, signal },
      )
      return rankAlbums(body['release-groups'] ?? [])
        .slice(0, 20)
        .map(toResult)
    },

    async getDetails(sourceId, signal) {
      if (!MBID.test(sourceId)) throw new Error(`Not a MusicBrainz ID: ${sourceId}`)
      const url = `${API}/release-group/${sourceId}?inc=artist-credits+genres+tags&fmt=json`
      return toDetails(await getJson<MbReleaseGroup>(url, { ttlMs: 7 * DAY, signal }))
    },
  }
}

/** Everything asked of MusicBrainz goes through here, which keeps to its pace. */
export const askMusicBrainz = createFetcher({
  source: 'MusicBrainz',
  minIntervalMs: 1100,
  cache: defaultCache(),
  // It's often busy for a few seconds.
  retries: 4,
})

export const musicBrainz = createMusicBrainz(askMusicBrainz)
