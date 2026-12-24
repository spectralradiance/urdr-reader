import { getTmdbKey } from '../settings/tmdbKey.ts'
import { DAY, createFetcher, defaultCache, type GetJson } from './http.ts'
import {
  MissingKeyError,
  type Provider,
  type ResultDetails,
  type SearchResult,
} from './provider.ts'

/**
 * Films from TMDB (https://developer.themoviedb.org). Each user brings their own free key,
 * so the app never ships one. TMDB's terms ask for its notice wherever its data is shown,
 * and its free tier is for non-commercial use (docs/PLAN.md, "Copyright and data sources").
 *
 * IDs are stored as "movie/603" and "person/31", since TMDB numbers each kind separately and
 * TV shows may come later.
 */
const API = 'https://api.themoviedb.org/3'
export const TMDB_NOTICE =
  'This product uses the TMDB API but is not endorsed or certified by TMDB.'

interface TmdbMovie {
  id: number
  title?: string
  release_date?: string
  poster_path?: string | null
}

export interface TmdbMovieDetails extends TmdbMovie {
  genres?: { name: string }[]
  credits?: { crew?: { id: number; name: string; job?: string }[] }
  keywords?: { keywords?: { name: string }[] }
}

export const posterUrl = (path: string | null | undefined) =>
  path ? `https://image.tmdb.org/t/p/w185${path}` : undefined

/**
 * TMDB takes either a v3 API key (32 hex characters, sent as a query parameter) or a v4 read
 * access token (a long JWT, sent as a bearer header).
 */
export function authFor(key: string): { param?: string; headers?: Record<string, string> } {
  return key.includes('.') ? { headers: { Authorization: `Bearer ${key}` } } : { param: key }
}

function toResult(m: TmdbMovie): SearchResult {
  const y = Number(m.release_date?.slice(0, 4))
  return {
    sourceId: String(m.id),
    type: 'movie',
    title: m.title || 'Untitled',
    year: Number.isInteger(y) && y > 0 ? y : undefined,
    coverUrl: posterUrl(m.poster_path),
  }
}

export function toDetails(m: TmdbMovieDetails): ResultDetails {
  const directors = (m.credits?.crew ?? []).filter((c) => c.job === 'Director')
  const unique = directors.filter((d, i) => directors.findIndex((o) => o.id === d.id) === i)
  return {
    ...toResult(m),
    byline: unique.map((d) => d.name).join(', ') || undefined,
    externalIds: { tmdb: `movie/${m.id}` },
    credits: unique.map((d) => ({
      name: d.name,
      role: 'director',
      externalIds: { tmdb: `person/${d.id}` },
    })),
    subjects: [
      ...new Set([
        ...(m.genres ?? []).map((g) => g.name),
        ...(m.keywords?.keywords ?? []).map((k) => k.name),
      ]),
    ].slice(0, 30),
  }
}

export function createTmdb(
  getJson: GetJson,
  getKey: () => string | null,
): Provider & {
  /** Checks a key with one uncached request; resolves to false if TMDB refuses it. */
  checkKey(key: string, signal?: AbortSignal): Promise<boolean>
} {
  async function call<T>(
    path: string,
    params: Record<string, string>,
    ttlMs: number,
    signal?: AbortSignal,
    key = getKey(),
  ) {
    if (!key) throw new MissingKeyError('Add your TMDB key in Settings to search films.')
    const auth = authFor(key)
    const query = new URLSearchParams(params)
    // The cache key leaves the API key out, so it never sits in the cache's key list.
    const cacheKey = `${API}${path}?${query}`
    if (auth.param) query.set('api_key', auth.param)
    return getJson<T>(`${API}${path}?${query}`, { ttlMs, cacheKey, headers: auth.headers, signal })
  }

  return {
    id: 'tmdb',
    name: 'TMDB',
    attribution: TMDB_NOTICE,
    homepage: 'https://www.themoviedb.org',
    type: 'movie',
    idsFor: (sourceId) => ({ tmdb: `movie/${sourceId}` }),

    async search(q, signal) {
      const body = await call<{ results?: TmdbMovie[] }>(
        '/search/movie',
        { query: q, include_adult: 'false' },
        DAY,
        signal,
      )
      return (body.results ?? []).slice(0, 20).map(toResult)
    },

    async getDetails(sourceId, signal) {
      if (!/^\d+$/.test(sourceId)) throw new Error(`Not a TMDB movie ID: ${sourceId}`)
      const movie = await call<TmdbMovieDetails>(
        `/movie/${sourceId}`,
        { append_to_response: 'credits,keywords' },
        7 * DAY,
        signal,
      )
      return toDetails(movie)
    },

    async checkKey(key, signal) {
      try {
        await call('/configuration', {}, 0, signal, key.trim())
        return true
      } catch (e) {
        if (e instanceof Error && 'status' in e && (e.status === 401 || e.status === 404))
          return false
        throw e
      }
    },
  }
}

export const tmdb = createTmdb(
  createFetcher({ source: 'TMDB', minIntervalMs: 50, cache: defaultCache() }),
  getTmdbKey,
)
