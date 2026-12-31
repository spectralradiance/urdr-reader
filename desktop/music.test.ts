import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { MusicStatus, Track } from '../src/features/music/types.ts'
import { byteRange } from './media.ts'
import { Music } from './music.ts'
import { matching, pickFront } from './pictures.ts'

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
    // Loading the page itself, which has the same address.
    expect(await ask('/music', { headers: { 'x-urdr': '' } })).toBeNull()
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

describe('covers', () => {
  it('are picked from among the pictures of the whole box', () => {
    expect(pickFront(['a.txt', 'Band - Album - Back.jpg', 'Band - Album - Front.jpg'])).toBe(
      'Band - Album - Front.jpg',
    )
    expect(pickFront(['AlbumArtSmall.jpg', 'Folder.jpg'])).toBe('Folder.jpg')
    expect(pickFront(['x-B1.jpg', 'x-CD.jpg', 'x-F1.jpg'])).toBe('x-F1.jpg')
    expect(pickFront(['back.jpg'])).toBe('back.jpg')
    expect(pickFront(['notes.txt'])).toBeUndefined()
  })

  it('match the same album by the same artist only', () => {
    const group = (title: string, name: string, type = 'Album') => ({
      id: `${title} ${type}`,
      title,
      'primary-type': type,
      'artist-credit': [{ name, artist: { name } }],
    })
    const found = matching(
      [
        group('Dawn', 'Others'),
        group('Dawn', 'The Band', 'Single'),
        group('Dawn', 'The Band'),
        group('Dawn Chorus', 'The Band'),
      ],
      { artist: 'Band', title: 'Dawn (EP) [192kb]' },
    )
    expect(found.map((g) => g.id)).toEqual(['Dawn Album', 'Dawn Single'])
  })

  it('come from nearby folders, or online when asked for', async () => {
    const songs = join(dir, 'more')
    const put = async (path: string, content: string | Buffer) => {
      await mkdir(join(songs, path, '..'), { recursive: true })
      await writeFile(join(songs, path), content)
    }
    await put('A/2001 - Scanned/01 - x.wav', wav())
    await put('A/2001 - Scanned/Covers/front.png', 'scan')
    await put('A/2002 - Double/CD 1/01 - x.wav', wav())
    await put('A/2002 - Double/cover.jpg', 'above')
    await put('A/2003 - Bare/01 - x.wav', wav())
    await put('A/2004 - Nowhere/01 - x.wav', wav())
    await put('B/notes.txt', '')
    const asked: string[] = []
    let busy = true
    const from = new Music({
      indexFile: join(dir, 'more-data', 'index.json'),
      defaultFolder: songs,
      libraryFolder: join(dir, 'library'),
      chooseFolder: async () => undefined,
      covers: {
        pauseMs: 0,
        fetch: async (input) => {
          const asking = decodeURIComponent(String(input))
          asked.push(asking)
          if (asking.includes('coverartarchive'))
            return new Response('found', { headers: { 'content-type': 'image/jpeg' } })
          if (busy) {
            busy = false
            return new Response('busy', { status: 503 })
          }
          const credit = [{ name: 'A', artist: { name: 'A' } }]
          return Response.json({
            'release-groups': asking.includes('Bare')
              ? [{ id: 'id-1', title: 'Bare', 'artist-credit': credit }]
              : [],
          })
        },
      },
    })
    await ask('/music', {}, from)
    await from.scan()
    const cover = async (path: string, at = from) => ask(`/music/cover/${url(path)}`, {}, at)
    expect(await (await cover('A/2001 - Scanned/01 - x.wav')).text()).toBe('scan')
    expect(await (await cover('A/2002 - Double/CD 1/01 - x.wav')).text()).toBe('above')
    expect((await cover('A/2003 - Bare/01 - x.wav')).status).toBe(204)
    expect(asked).toEqual([])

    await from.findCovers()
    expect(await (await cover('A/2003 - Bare/01 - x.wav')).text()).toBe('found')
    expect((await cover('A/2004 - Nowhere/01 - x.wav')).status).toBe(204)
    expect(((await (await ask('/music', {}, from)).json()) as MusicStatus).covers).toEqual({
      looking: false,
      done: 2,
      total: 2,
      found: 1,
    })
    expect(asked.some((u) => /Scanned|Double/.test(u))).toBe(false)

    // Neither is asked about again so soon.
    const before = asked.length
    await from.findCovers()
    expect(asked).toHaveLength(before)
  })
})
