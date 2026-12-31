import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkHostName, feedLinks, isPrivateIp, looksLikeFeed, relayFeed } from './feed.ts'

const RSS = '<?xml version="1.0"?><rss version="2.0"><channel><title>x</title></channel></rss>'

function mockFetch(routes: Record<string, () => Response>) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL | string) => {
      const url = input.toString()
      calls.push(url)
      const route = routes[url]
      return route ? route() : new Response('not found', { status: 404 })
    }),
  )
  return calls
}

afterEach(() => vi.unstubAllGlobals())

describe('relayFeed', () => {
  it('passes a feed through with its final URL and caching headers', async () => {
    mockFetch({
      'https://a.example.com/feed': () =>
        new Response(RSS, { headers: { etag: '"v1"', 'last-modified': 'Mon' } }),
    })
    const res = await relayFeed({ url: 'https://a.example.com/feed' }, checkHostName)
    expect(res.status).toBe(200)
    expect(res.headers.get('x-feed-url')).toBe('https://a.example.com/feed')
    expect(res.headers.get('x-etag')).toBe('"v1"')
    expect(await res.text()).toBe(RSS)
  })

  it('refuses to relay HTML unless discovering, then finds the advertised feed', async () => {
    const page = `<html><head><link rel="alternate" type="application/rss+xml" href="/posts.rss"></head></html>`
    mockFetch({
      'https://b.example.com/': () => new Response(page),
      'https://b.example.com/posts.rss': () => new Response(RSS),
    })
    expect((await relayFeed({ url: 'https://b.example.com/' }, checkHostName)).status).toBe(422)
    const found = await relayFeed({ url: 'https://b.example.com/', discover: true }, checkHostName)
    expect(found.status).toBe(200)
    expect(found.headers.get('x-feed-url')).toBe('https://b.example.com/posts.rss')
  })

  it('finds a podcast’s feed from its page on Apple Podcasts, and says why Spotify can’t', async () => {
    mockFetch({
      'https://itunes.apple.com/lookup?entity=podcast&id=42': () =>
        Response.json({ results: [{ feedUrl: 'https://show.example.com/rss' }] }),
      'https://show.example.com/rss': () => new Response(RSS),
    })
    const ask = (url: string) => relayFeed({ url, discover: true }, checkHostName)
    const found = await ask('https://podcasts.apple.com/us/podcast/a-show/id42?i=1000')
    expect(found.headers.get('x-feed-url')).toBe('https://show.example.com/rss')
    const not = await ask('https://open.spotify.com/show/abc')
    expect([not.status, await not.text()]).toEqual([422, expect.stringMatching(/Apple Podcasts/)])
  })

  it('follows redirects, checking each hop', async () => {
    mockFetch({
      'https://c.example.com/feed': () =>
        new Response(null, { status: 301, headers: { location: 'http://127.0.0.1/feed' } }),
    })
    const res = await relayFeed({ url: 'https://c.example.com/feed' }, checkHostName)
    expect(res.status).toBe(502)
    expect(await res.text()).toMatch(/not publicly reachable/)
  })

  it('forwards conditional headers and passes 304 through', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 304 }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await relayFeed({ url: 'https://d.example.com/feed', etag: '"v1"' }, checkHostName)
    expect(res.status).toBe(304)
    const init = (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1]
    expect((init.headers as Record<string, string>)['if-none-match']).toBe('"v1"')
  })

  it('rejects bad input', async () => {
    expect((await relayFeed({ url: null }, checkHostName)).status).toBe(400)
    expect((await relayFeed({ url: 'file:///etc/passwd' }, checkHostName)).status).toBe(502)
    expect((await relayFeed({ url: 'https://u:p@e.example.com/' }, checkHostName)).status).toBe(502)
  })
})

describe('host checks', () => {
  it.each(['localhost', '127.0.0.1', '10.1.2.3', '192.168.0.1', '169.254.1.1', 'printer', '[::1]'])(
    'refuses %s',
    (host) => expect(() => checkHostName(new URL(`http://${host}/`))).toThrow(),
  )
  it('allows public hosts', () =>
    expect(() => checkHostName(new URL('https://example.substack.com/'))).not.toThrow())
  it('knows private IPv6 and mapped IPv4', () => {
    expect(isPrivateIp('fd00::1')).toBe(true)
    expect(isPrivateIp('::ffff:10.0.0.1')).toBe(true)
    expect(isPrivateIp('2606:4700::1')).toBe(false)
  })
})

describe('feed detection', () => {
  it('looksLikeFeed', () => {
    expect(looksLikeFeed(RSS)).toBe(true)
    expect(looksLikeFeed('<feed xmlns="http://www.w3.org/2005/Atom">')).toBe(true)
    expect(looksLikeFeed('<!doctype html><html><body>rss</body></html>')).toBe(false)
  })
  it('feedLinks puts advertised feeds first, then common paths', () => {
    const links = feedLinks(
      '<link rel="alternate" type="application/atom+xml" href="https://e.example.com/atom">',
      new URL('https://e.example.com/blog/'),
    ).map(String)
    expect(links[0]).toBe('https://e.example.com/atom')
    expect(links).toContain('https://e.example.com/feed')
  })
})
