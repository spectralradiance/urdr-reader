import { beforeAll, expect, it, vi } from 'vitest'

beforeAll(() => vi.stubGlobal('location', { protocol: 'urdr:' }))

it('knows which part of the app a page is in', async () => {
  const { sectionOf } = await import('./sections.ts')
  const at = (path: string, ofMusic = false) => sectionOf(path, ofMusic)
  expect(['/', '/library', '/book/pg1', '/item/x', '/stats'].map((p) => at(p))).toEqual(
    Array(5).fill('books'),
  )
  expect(at('/item/x', true)).toBe('music')
  expect(at('/person/x', true)).toBe('music')
  expect([at('/music'), at('/feeds/manage'), at('/quotes')]).toEqual(['music', 'feeds', 'quotes'])
  expect([at('/podcasts'), at('/podcasts/x')]).toEqual(['podcasts', 'podcasts'])
  expect(at('/settings')).toBeNull()
})
