import { describe, expect, it } from 'vitest'
import { MissingKeyError } from './provider.ts'
import { mockFetch, testFetcher, urlOf } from './testing.ts'
import { authFor, createTmdb, toDetails, type TmdbMovieDetails } from './tmdb.ts'

const alien: TmdbMovieDetails = {
  id: 348,
  title: 'Alien',
  release_date: '1979-05-25',
  poster_path: '/vfrQk5IPloGg1v9Rzbh2Eg3VGyM.jpg',
  genres: [{ name: 'Horror' }, { name: 'Science Fiction' }],
  credits: {
    crew: [
      { id: 578, name: 'Ridley Scott', job: 'Director' },
      { id: 578, name: 'Ridley Scott', job: 'Director' },
      { id: 1, name: 'Someone Else', job: 'Producer' },
    ],
  },
  keywords: { keywords: [{ name: 'space' }, { name: 'Horror' }] },
}

const V3_KEY = '0123456789abcdef0123456789abcdef'
const V4_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJ4In0.signature'

const provider = (key: string | null = V3_KEY) => createTmdb(testFetcher().getJson, () => key)

describe('TMDB', () => {
  it('maps a movie into the shared shape, crediting its directors', () => {
    expect(toDetails(alien)).toEqual({
      sourceId: '348',
      type: 'movie',
      title: 'Alien',
      year: 1979,
      coverUrl: 'https://image.tmdb.org/t/p/w185/vfrQk5IPloGg1v9Rzbh2Eg3VGyM.jpg',
      byline: 'Ridley Scott',
      externalIds: { tmdb: 'movie/348' },
      credits: [{ name: 'Ridley Scott', role: 'director', externalIds: { tmdb: 'person/578' } }],
      subjects: ['Horror', 'Science Fiction', 'space'],
    })
  })

  it('sends a v3 key as a parameter and a v4 token as a header', () => {
    expect(authFor(V3_KEY)).toEqual({ param: V3_KEY })
    expect(authFor(V4_TOKEN)).toEqual({ headers: { Authorization: `Bearer ${V4_TOKEN}` } })
  })

  it('asks for a key before searching', async () => {
    const fetch = mockFetch(() => Response.json({ results: [] }))
    await expect(provider(null).search('alien')).rejects.toThrow(MissingKeyError)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('searches with the key and leaves it out of the cache', async () => {
    const fetch = mockFetch(() => Response.json({ results: [alien] }))
    const t = provider()
    const [hit] = await t.search('alien')
    expect(hit).toMatchObject({ sourceId: '348', title: 'Alien', year: 1979 })
    expect(urlOf(fetch).searchParams.get('api_key')).toBe(V3_KEY)
    expect(urlOf(fetch).searchParams.get('include_adult')).toBe('false')
    await t.search('alien')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('sends a token as a bearer header, not in the URL', async () => {
    const fetch = mockFetch(() => Response.json(alien))
    await provider(V4_TOKEN).getDetails('348')
    const [url, init] = fetch.mock.calls[0]!
    expect(String(url)).not.toContain('api_key')
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${V4_TOKEN}`)
    expect(urlOf(fetch).searchParams.get('append_to_response')).toBe('credits,keywords')
  })

  it('checks a key without caching the answer', async () => {
    const fetch = mockFetch(
      () => new Response('', { status: 401 }),
      () => Response.json({ images: {} }),
    )
    const t = provider(null)
    expect(await t.checkKey('bad')).toBe(false)
    expect(await t.checkKey(V3_KEY)).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
