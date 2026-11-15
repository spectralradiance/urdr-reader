import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseProfileHandle } from '../src/feeds/substackProfile.ts'
import { relaySubstackProfile, toProfile, toPublication } from './substackProfile.ts'

afterEach(() => vi.unstubAllGlobals())

describe('toPublication', () => {
  it('uses the custom domain when the publication has one', () =>
    expect(
      toPublication({
        name: 'Freedom to Offend',
        subdomain: 'paulfinlayson',
        custom_domain: 'www.freedomtoffend.com',
        custom_domain_optional: false,
        logo_url: 'https://substack-post-media.s3.amazonaws.com/logo.png',
      }),
    ).toEqual({
      name: 'Freedom to Offend',
      siteUrl: 'https://www.freedomtoffend.com/',
      feedUrl: 'https://www.freedomtoffend.com/feed',
      logo: 'https://substack-post-media.s3.amazonaws.com/logo.png',
    }))

  it('falls back to name.substack.com', () =>
    expect(toPublication({ name: 'X', subdomain: 'xpub', custom_domain: null })).toMatchObject({
      feedUrl: 'https://xpub.substack.com/feed',
    }))

  it('rejects entries it cannot turn into a feed, and non-https logos', () => {
    expect(toPublication({ name: 'X', subdomain: 'bad/../path' })).toBeNull()
    expect(toPublication({ subdomain: 'ok', logo_url: 'http://x.example.com/a.png' })?.logo).toBe(
      undefined,
    )
  })
})

it('toProfile keeps names, de-duplicates and reads the truncated flag', () => {
  const profile = toProfile(
    {
      name: 'Scott Alexander',
      handle: 'scottalexander',
      email: 'never-copied@example.com',
      subscriptionsTruncated: true,
      subscriptions: [
        { publication: { name: 'A', subdomain: 'a' } },
        { publication: { name: 'A again', subdomain: 'a' } },
        { publication: null },
        { publication: { name: 'B', subdomain: 'b' } },
      ],
    },
    'scottalexander',
  )
  expect(profile.publications.map((p) => p.name)).toEqual(['A', 'B'])
  expect(profile.truncated).toBe(true)
  expect(JSON.stringify(profile)).not.toContain('never-copied')
})

describe('relaySubstackProfile', () => {
  it('only ever asks substack.com, for a valid handle', async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ name: 'N', handle: 'n', subscriptions: [] })),
    )
    vi.stubGlobal('fetch', fetchMock)
    expect((await relaySubstackProfile('n')).status).toBe(200)
    expect(String((fetchMock.mock.calls[0] as unknown as [string])[0])).toBe(
      'https://substack.com/api/v1/user/n/public_profile',
    )
    expect((await relaySubstackProfile('../../evil')).status).toBe(400)
    expect((await relaySubstackProfile(null)).status).toBe(400)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports an unknown handle', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 })),
    )
    const res = await relaySubstackProfile('nobody')
    expect(res.status).toBe(404)
    expect(await res.text()).toMatch(/No Substack profile called @nobody/)
  })
})

describe('parseProfileHandle', () => {
  it.each([
    ['@scottalexander', 'scottalexander'],
    ['scottalexander', 'scottalexander'],
    ['substack.com/@scottalexander', 'scottalexander'],
    ['https://substack.com/@scottalexander/reads', 'scottalexander'],
    ['https://www.substack.com/@a_b.c', 'a_b.c'],
  ])('%s → %s', (input, handle) => expect(parseProfileHandle(input)).toBe(handle))

  it.each(['', 'https://example.com/@x', 'name.substack.com', 'substack.com/profile/123-x'])(
    'rejects %s',
    (input) => expect(parseProfileHandle(input)).toBeNull(),
  )
})
