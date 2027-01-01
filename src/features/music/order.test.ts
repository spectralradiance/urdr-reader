import { expect, it } from 'vitest'
import type { Entry } from './merge.ts'
import { lastPlayed, mixed, recentFirst } from './order.ts'
import type { Track } from './types.ts'

const album = (title: string, liked = false): Entry => ({
  key: title,
  title,
  artist: 'The Band',
  tracks: [{ path: `${title}/1.mp3` } as Track],
  kept: liked ? { id: title, title, artist: 'The Band', liked, tags: [] } : undefined,
})
const listen = (at: string, path: string, name = '') => ({
  at,
  path,
  artist: 'Band',
  album: name,
})
const titles = (albums: Entry[]) => albums.map((a) => a.title)

it('puts what was heard last first, then liked albums, then the rest', () => {
  const albums = [album('Never'), album('Old'), album('Liked', true), album('New'), album('Moved')]
  const last = lastPlayed(albums, [
    listen('2026-12-03', 'New/1.mp3'),
    listen('2026-12-01', 'Old/1.mp3'),
    listen('2026-11-01', 'New/1.mp3'),
    listen('2026-12-02', 'elsewhere/1.mp3', 'Moved (Remastered)'),
    listen('2026-12-09', 'gone/1.mp3', 'Unknown'),
  ])
  expect(titles(recentFirst(albums, last))).toEqual(['New', 'Moved', 'Old', 'Liked', 'Never'])
})

it('mixes albums differently for each seed, and the same again for one', () => {
  const albums = Array.from({ length: 30 }, (_, i) => album(`Album ${i}`))
  const first = titles(mixed(albums, '1'))
  expect(first).toEqual(titles(mixed(albums.toReversed(), '1')))
  expect(first.toSorted()).toEqual(titles(albums).toSorted())
  const firsts = new Set(Array.from({ length: 40 }, (_, s) => mixed(albums, String(s))[0].key))
  expect(firsts.size).toBeGreaterThan(12)
})
