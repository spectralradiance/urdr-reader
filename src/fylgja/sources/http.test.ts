import { describe, expect, it } from 'vitest'
import { HttpError } from './http.ts'
import { mockFetch, testFetcher } from './testing.ts'

const ok = (body: unknown) => () => Response.json(body)
const status = (s: number, headers?: Record<string, string>) => () =>
  new Response('', { status: s, headers })

describe('createFetcher', () => {
  it('answers a repeat request from the cache until it expires', async () => {
    const { getJson, advance } = testFetcher()
    const fetch = mockFetch(ok({ n: 1 }), ok({ n: 2 }))
    expect(await getJson('https://x.test/a', { ttlMs: 1000 })).toEqual({ n: 1 })
    expect(await getJson('https://x.test/a', { ttlMs: 1000 })).toEqual({ n: 1 })
    expect(fetch).toHaveBeenCalledTimes(1)
    advance(1001)
    expect(await getJson('https://x.test/a', { ttlMs: 1000 })).toEqual({ n: 2 })
  })

  it('caches under the given key, so a secret in the URL is never a cache key', async () => {
    const { getJson } = testFetcher()
    const fetch = mockFetch(ok({ n: 1 }))
    await getJson('https://x.test/a?api_key=one', { ttlMs: 1000, cacheKey: 'a' })
    await getJson('https://x.test/a?api_key=two', { ttlMs: 1000, cacheKey: 'a' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('spaces requests to one source', async () => {
    const { getJson, sleeps } = testFetcher(1100)
    mockFetch(ok({}))
    await Promise.all([
      getJson('https://x.test/1', { ttlMs: 0 }),
      getJson('https://x.test/2', { ttlMs: 0 }),
      getJson('https://x.test/3', { ttlMs: 0 }),
    ])
    expect(sleeps).toEqual([1100, 1100])
  })

  it('retries when the source is busy, honouring Retry-After', async () => {
    const { getJson, sleeps } = testFetcher()
    const fetch = mockFetch(status(503), status(429, { 'Retry-After': '3' }), ok({ n: 1 }))
    expect(await getJson('https://x.test/a', { ttlMs: 0 })).toEqual({ n: 1 })
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(sleeps).toEqual([1500, 3000])
  })

  it('gives up after the retries and caches nothing', async () => {
    const { getJson } = testFetcher()
    const fetch = mockFetch(status(503), status(503), status(503), ok({ n: 1 }))
    await expect(getJson('https://x.test/a', { ttlMs: 1000 })).rejects.toThrow(HttpError)
    expect(await getJson('https://x.test/a', { ttlMs: 1000 })).toEqual({ n: 1 })
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it("doesn't retry other errors", async () => {
    const { getJson } = testFetcher()
    const fetch = mockFetch(status(404))
    await expect(getJson('https://x.test/a', { ttlMs: 0 })).rejects.toThrow('Test answered 404')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
