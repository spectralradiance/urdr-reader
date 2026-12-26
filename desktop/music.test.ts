import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MusicStatus, Track } from '../src/features/music/types.ts'
import { byteRange, Music } from './music.ts'

/** A short, silent WAV with no tags. */
function wav(samples = 800) {
  const b = Buffer.alloc(44 + samples)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + samples, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(8000, 24)
  b.writeUInt32LE(8000, 28)
  b.writeUInt16LE(1, 32)
  b.writeUInt16LE(8, 34)
  b.write('data', 36)
  b.writeUInt32LE(samples, 40)
  return b
}

let dir: string
let music: Music
const make = () =>
  new Music({
    indexFile: join(dir, 'data', 'index.json'),
    defaultFolder: join(dir, 'songs'),
    libraryFolder: join(dir, 'library'),
    chooseFolder: async () => undefined,
  })
const ask = async (path: string, init: RequestInit = {}, from = music) =>
  (await from.serve(
    new Request(`urdr://app${path}`, { ...init, headers: { 'x-urdr': '1', ...init.headers } }),
  ))!
const SONG = 'folk/Some Artist/1999 - An Album/02 - A Song.wav'
const url = (path: string) => path.split('/').map(encodeURIComponent).join('/')

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'urdr-music-'))
  const album = join(dir, 'songs', 'folk', 'Some Artist', '1999 - An Album')
  await mkdir(album, { recursive: true })
  await writeFile(join(album, '02 - A Song.wav'), wav())
  await writeFile(join(album, 'cover.jpg'), 'picture')
  await writeFile(join(album, 'old.wma'), 'x')
  await writeFile(join(dir, 'songs', 'broken.mp3'), 'not music')
  await writeFile(join(dir, 'secret.wav'), wav())
  music = make()
  await ask('/music')
  await music.scan()
})
afterAll(() => rm(dir, { recursive: true }))

describe('what was heard', () => {
  const listen = (id: string, at: string) =>
    ({ id, at, seconds: 60, path: SONG, title: 'T', artist: 'A', album: 'B' }) as const
  const post = (body: unknown) =>
    ask('/music/listens', { method: 'POST', body: JSON.stringify(body) })

  it('is added to, and read past a damaged or repeated line', async () => {
    expect(await (await ask('/music/listens')).json()).toEqual([])
    const [a, b] = [listen('a', '2026-01-02T00:00:00Z'), listen('b', '2026-01-01T00:00:00Z')]
    expect((await post([a])).status).toBe(204)
    await appendFile(join(dir, 'library', 'listening.jsonl'), '{"id":\n')
    await post([a, b])
    expect(await (await ask('/music/listens')).json()).toEqual([b, a])
  })

  it('refuses anything else', async () => {
    expect((await post([{ id: 'x' }])).status).toBe(400)
    expect((await post({})).status).toBe(400)
  })
})

it('looks in the only folder inside the usual one', async () => {
  const outer = join(dir, 'usual')
  await mkdir(join(outer, 'mine'), { recursive: true })
  await writeFile(join(outer, 'desktop.ini'), '')
  const folder = async () => {
    const from = new Music({
      indexFile: join(dir, 'none.json'),
      defaultFolder: outer,
      libraryFolder: dir,
      chooseFolder: async () => undefined,
    })
    return ((await (await ask('/music', {}, from)).json()) as MusicStatus).folder
  }
  expect(await folder()).toBe(join(outer, 'mine'))
  await writeFile(join(outer, 'a.mp3'), '')
  expect(await folder()).toBe(outer)
})

describe('the music folder', () => {
  it('lists songs, naming one with no tags after its file and folders', async () => {
    const tracks = (await (await ask('/music/tracks')).json()) as Track[]
    expect(tracks.map((t) => t.path).toSorted()).toEqual(['broken.mp3', SONG])
    expect(tracks.find((t) => t.path === SONG)).toMatchObject({
      title: 'A Song',
      artist: 'Some Artist',
      album: 'An Album',
      track: 2,
      year: 1999,
    })
    expect((await (await ask('/music')).json()) as MusicStatus).toMatchObject({
      tracks: 2,
      unplayable: 1,
      known: true,
    })
  })

  it('remembers them the next time', async () => {
    expect(await (await ask('/music/tracks', {}, make())).json()).toHaveLength(2)
  })

  it('plays a whole song, or the part asked for', async () => {
    const whole = await ask(`/music/file/${url(SONG)}`)
    expect(whole.headers.get('content-type')).toBe('audio/wav')
    expect((await whole.arrayBuffer()).byteLength).toBe(844)
    const part = await ask(`/music/file/${url(SONG)}`, { headers: { range: 'bytes=0-3' } })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe('bytes 0-3/844')
    expect(await part.text()).toBe('RIFF')
  })

  it('gives the picture in the album’s folder', async () => {
    expect(await (await ask(`/music/cover/${url(SONG)}`)).text()).toBe('picture')
  })

  it('reaches nothing but the songs it found', async () => {
    expect((await ask(`/music/file/${encodeURIComponent('../secret.wav')}`)).status).toBe(404)
    expect(
      (await ask(`/music/file/${url(SONG).replace('02%20-%20A%20Song.wav', 'cover.jpg')}`)).status,
    ).toBe(404)
    expect((await ask('/music/tracks', { headers: { 'x-urdr': '0' } })).status).toBe(403)
  })

  it('keeps playlists in the library folder, and refuses anything else', async () => {
    expect(await (await ask('/music/saved')).json()).toEqual({ v: 1, favorites: [], playlists: [] })
    const saved = {
      v: 1,
      favorites: [SONG],
      playlists: [{ id: 'a', name: 'Rain', tracks: [SONG] }],
    }
    await ask('/music/saved', { method: 'PUT', body: JSON.stringify(saved) })
    expect(JSON.parse(await readFile(join(dir, 'library', 'music.json'), 'utf8'))).toEqual(saved)
    expect((await ask('/music/saved', { method: 'PUT', body: '{"v":1}' })).status).toBe(500)
    expect(await (await ask('/music/saved')).json()).toEqual(saved)
  })
})

describe('byteRange', () => {
  it('reads the ranges an <audio> element asks for', () => {
    expect(byteRange(null, 100)).toBeNull()
    expect(byteRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 })
    expect(byteRange('bytes=10-500', 100)).toEqual({ start: 10, end: 99 })
    expect(byteRange('bytes=-20', 100)).toEqual({ start: 80, end: 99 })
    expect(byteRange('bytes=100-', 100)).toBe('invalid')
  })
})
