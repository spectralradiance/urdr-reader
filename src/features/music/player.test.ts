import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Track } from './types.ts'

const songs = ['a', 'b', 'c', 'd'].map((title): Track => ({
  path: title,
  title,
  artist: '',
  album: '',
  size: 1,
  mtime: 1,
}))
const [a, b, c, d] = songs

/** Where each song is, as downloads.ts would say. */
let places: Record<string, 'here' | 'coming' | 'away'>
let changed: () => void
vi.mock('./downloads.ts', () => ({
  whereIs: (t: Track) => places[t.path],
  subscribe: (f: () => void) => ((changed = f), () => {}),
}))
vi.mock('./sound.ts', () => ({ sound: { use: () => {}, setVolume: () => {} } }))

class FakeAudio extends EventTarget {
  src = ''
  currentTime = 0
  play = async () => void this.dispatchEvent(new Event('play'))
  pause = () => void this.dispatchEvent(new Event('pause'))
  load = () => {}
  getAttribute = () => this.src
  removeAttribute = () => void (this.src = '')
}

let player: (typeof import('./player.ts'))['player']
const now = () => {
  const { queue, at, playing, waiting } = player.get()
  return { on: queue[at]?.title, playing, waiting }
}

beforeEach(async () => {
  places = { a: 'here', b: 'away', c: 'coming', d: 'here' }
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
  vi.stubGlobal('fetch', async () => new Response('{}'))
  vi.resetModules()
  ;({ player } = await import('./player.ts'))
})

describe('playing on a phone or tablet', () => {
  it('leaves out what isn’t there, and waits for what’s on its way', () => {
    player.play(songs)
    expect(player.get().queue).toEqual([a, c, d])
    expect(now()).toEqual({ on: 'a', playing: true, waiting: false })
    player.skip(1)
    expect(now()).toEqual({ on: 'c', playing: false, waiting: true })
    places.c = 'here'
    changed()
    expect(now()).toEqual({ on: 'c', playing: true, waiting: false })
  })

  it('goes on to the next when the song it waits for isn’t coming after all', () => {
    player.play(songs, 2)
    places.c = 'away'
    changed()
    expect(now()).toEqual({ on: 'd', playing: true, waiting: false })
  })

  it('starts nothing when none of it is there', () => {
    player.play([b])
    expect(now().on).toBeUndefined()
  })

  it('goes past a song cleared while it was queued, and stops after the last', () => {
    player.play(songs)
    places.c = 'away'
    player.skip(1)
    expect(now().on).toBe(d.title)
    player.skip(1)
    expect(player.get().queue).toEqual([])
  })
})
