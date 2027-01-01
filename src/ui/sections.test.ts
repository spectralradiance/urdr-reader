import { beforeAll, expect, it, vi } from 'vitest'

beforeAll(() => vi.stubGlobal('location', { protocol: 'urdr:' }))

it('knows which part of the app a page is in', async () => {
  const { sectionOf } = await import('./sections.ts')
  const at = (path: string, ofMusic = false) => sectionOf(path, ofMusic)
  const read = ['/', '/library', '/book/pg1', '/item/x', '/stats', '/quotes/x', '/feeds/manage']
  expect(read.map((p) => at(p))).toEqual(Array(read.length).fill('read'))
  const listen = ['/music', '/podcasts', '/podcasts/x', '/sounds']
  expect(listen.map((p) => at(p))).toEqual(Array(listen.length).fill('listen'))
  expect([at('/item/x', true), at('/person/x', true)]).toEqual(['listen', 'listen'])
  expect(at('/settings')).toBeNull()
})

it('marks the page that is open, and keeps the search when the music is shown another way', async () => {
  const { pagesOf } = await import('./sections.ts')
  const on = (section: 'read' | 'listen', url: string) => {
    const { pathname, search } = new URL(url, 'https://x')
    return pagesOf(section, pathname, new URLSearchParams(search))
      .filter((p) => p.on)
      .map((p) => p.label)
  }
  expect(on('read', '/feeds/manage')).toEqual(['Feeds'])
  expect(on('read', '/item/x')).toEqual([])
  expect(on('listen', '/music')).toEqual(['Albums'])
  expect(on('listen', '/music?view=songs')).toEqual(['Songs'])
  expect(on('listen', '/podcasts/x')).toEqual(['Podcasts'])
  const songs = pagesOf('listen', '/music', new URLSearchParams('q=rain&album=a'))
  expect(songs.find((p) => p.label === 'Songs')!.to).toBe('/music?q=rain&view=songs')
})
