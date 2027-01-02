import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Track } from './types.ts'

vi.mock('../../fylgja/storage/computer.ts', () => ({ fromComputer: () => true }))

const song = (name: string): Track => ({
  path: `Album/${name}.mp3`,
  title: name,
  artist: 'Ann',
  album: 'Album',
  size: 1e7,
  mtime: 1,
})
const [a, b, c] = ['a', 'b', 'c'].map(song)
const nameOf = (url: string) => /(\w)\.mp3$/.exec(url)![1]

/** Songs asked of the computer, each answered when the test says. */
let asked: string[]
let answer: Map<string, (r: Response | Error) => void>
let stored: Map<string, Response>
let downloads: typeof import('./downloads.ts')

const arrive = async (name: string, r: Response | Error = new Response('sound')) => {
  await vi.waitFor(() => expect(answer.has(name)).toBe(true))
  answer.get(name)!(r)
  answer.delete(name)
}
const where = () => [a, b, c].map(downloads.whereIs)

beforeEach(async () => {
  asked = []
  answer = new Map()
  stored = new Map()
  vi.stubGlobal('caches', {
    open: async () => ({
      keys: async () => [...stored.keys()].map((u) => ({ url: `http://home${u}` })),
      put: async (url: string, r: Response) => void stored.set(url, r),
      delete: async (url: string) => stored.delete(url),
    }),
  })
  vi.stubGlobal('fetch', (url: string, { signal }: RequestInit = {}) => {
    if (url.startsWith('/music/cover/')) return Promise.resolve(new Response(null, { status: 204 }))
    asked.push(nameOf(url))
    return new Promise<Response>((done, fail) => {
      answer.set(nameOf(url), (r) => (r instanceof Error ? fail(r) : done(r)))
      signal?.addEventListener('abort', () => fail(new DOMException('Stopped', 'AbortError')))
    })
  })
  vi.resetModules()
  downloads = await import('./downloads.ts')
})

describe('downloading songs', () => {
  it('says where each song is as an album arrives', async () => {
    expect(where()).toEqual(['away', 'away', 'away'])
    const done = downloads.download([a, b])
    await arrive('a')
    await vi.waitFor(() => expect(where()).toEqual(['here', 'coming', 'away']))
    await arrive('b')
    await done
    expect(where()).toEqual(['here', 'here', 'away'])
    await downloads.removeDownloads([a])
    expect(where()).toEqual(['away', 'here', 'away'])
  })

  it('fetches a song asked for alone before the rest of an album', async () => {
    const done = downloads.download([a, b])
    await vi.waitFor(() => expect(asked).toEqual(['a']))
    await downloads.download([c], true)
    for (const name of ['a', 'c', 'b']) await arrive(name)
    await done
    expect(asked).toEqual(['a', 'c', 'b'])
  })

  it('stops one song, even the one on its way, and goes on with the others', async () => {
    const done = downloads.download([a, b, c])
    await vi.waitFor(() => expect(asked).toEqual(['a']))
    downloads.cancelDownloads([a, b])
    await arrive('c')
    await done
    expect(where()).toEqual(['away', 'away', 'here'])
    expect(asked).toEqual(['a', 'c'])
  })

  it('goes past a song that’s gone, but stops when the computer can’t be reached', async () => {
    const done = downloads.download([a, b, c])
    await arrive('a', new Response('No such song', { status: 404 }))
    await arrive('b')
    await arrive('c', new TypeError('Failed to fetch'))
    await done
    expect(where()).toEqual(['away', 'here', 'away'])
  })
})
