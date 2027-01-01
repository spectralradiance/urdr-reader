import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { request as ask } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sync } from '@norn-apps/git-sync'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hosts } from '../src/fylgja/sync/exchange.ts'
import { Devices } from './devices.ts'
import { Exchange } from './exchange.ts'
import { playFile } from './media.ts'
import { privateNetwork, Share } from './share.ts'

let dir: string
let devices: Devices
let share: Share
let base: string
let now: number
/** What reached the parts behind the door. */
let reached: string[]

const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo
      s.close(() => done(port))
    })
  })

const ours = { 'x-urdr': '1' }
const pair = (code: string, headers: Record<string, string> = ours) =>
  fetch(`${base}/device/pair`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ code, name: 'Tablet' }),
  })
const cookieOf = (response: Response) => response.headers.getSetCookie()[0]?.split(';')[0] ?? ''
const letIn = async () => cookieOf(await pair(devices.newCode().code))

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'urdr-share-'))
  const root = join(dir, 'dist')
  await mkdir(root)
  await writeFile(join(root, 'index.html'), '<html><head><title>Urdr</title></head></html>')
  await writeFile(join(root, 'sw.js'), 'self')
  await writeFile(join(dir, 'song.mp3'), '0123456789')
  now = Date.parse('2027-01-01T12:00:00Z')
  devices = new Devices(join(dir, 'data', 'devices.json'), () => now)
  const exchange = new Exchange({
    folder: join(dir, 'data', 'exchange'),
    booksFolder: join(dir, 'books'),
  })
  reached = []
  const noted = (name: string) => async (request: Request) => {
    reached.push(`${name} ${request.method} ${new URL(request.url).pathname}`)
    return name === 'music' ? playFile(join(dir, 'song.mp3'), request) : new Response('ok')
  }
  const port = await freePort()
  share = new Share({
    devices,
    root,
    port,
    exchange: (r) => exchange.serve(r),
    music: noted('music'),
    resources: noted('resources'),
    relay: noted('relay'),
  })
  await share.start()
  expect(share.error).toBeUndefined()
  base = `http://127.0.0.1:${port}`
})
afterEach(async () => {
  vi.unstubAllGlobals()
  share.stop()
  await rm(dir, { recursive: true })
})

describe('the door', () => {
  it('shows a stranger the app and nothing else', async () => {
    const page = await fetch(`${base}/lists`)
    expect(await page.text()).toContain('<meta name="urdr-computer"')
    expect((await fetch(`${base}/sw.js`)).headers.get('content-type')).toContain('javascript')
    for (const path of [
      '/exchange/head',
      '/exchange/books',
      '/music',
      '/music/tracks',
      '/music/file/a.mp3',
      '/music/listens',
      '/resources',
      '/resources/a.pdf',
      '/proxy/feed?url=https://example.org',
    ])
      expect([path, (await fetch(base + path, { headers: ours })).status]).toEqual([path, 401])
    expect(reached).toEqual([])
    const made = await fetch(`${base}/music/file/a.mp3`, {
      headers: { ...ours, cookie: 'urdr-device=made-up' },
    })
    expect(made.status).toBe(401)
  })

  it('lets one device in with the code, and shuts it out again', async () => {
    const { code } = devices.newCode()
    expect((await pair(code, {})).status).toBe(403) // As from another site's page.
    const answer = await pair(` ${code.toLowerCase()} `)
    expect(answer.status).toBe(204)
    expect(answer.headers.getSetCookie()[0]).toMatch(/HttpOnly; Secure; SameSite=Strict/)
    expect((await pair(code)).status).toBe(403) // Used.

    const headers = { ...ours, cookie: cookieOf(answer) }
    expect((await fetch(`${base}/exchange/head`, { headers })).status).toBe(200)
    const [device] = await devices.list()
    expect(device).toMatchObject({ name: 'Tablet' })
    expect(JSON.stringify(device)).not.toContain('hash')
    // Nothing that would open the door is written down.
    const secret = cookieOf(answer).split('=')[1]
    expect(await readFile(join(dir, 'data', 'devices.json'), 'utf8')).not.toContain(secret)

    await devices.remove(device.id)
    expect((await fetch(`${base}/exchange/head`, { headers })).status).toBe(401)
  })

  it('gives up a code after ten minutes, or five wrong ones', async () => {
    const { code } = devices.newCode()
    now += 11 * 60_000
    expect((await pair(code)).status).toBe(403)
    const next = devices.newCode().code
    for (let i = 0; i < 5; i++) expect((await pair('WRONG')).status).toBe(403)
    expect((await pair(next)).status).toBe(403)
  })

  it('does nothing to the computer itself for a device that is let in', async () => {
    const headers = { ...ours, cookie: await letIn() }
    for (const [method, path] of [
      ['POST', '/music/scan'],
      ['POST', '/music/folder'],
      ['POST', '/music/covers'],
      ['POST', '/resources/a.pdf'],
      ['PUT', '/files/items/a.json'],
      ['DELETE', '/book-files/a.epub'],
      ['POST', '/show-library'],
      ['POST', '/sharing/off'],
      ['POST', '/speech'],
    ])
      expect([path, (await fetch(base + path, { method, headers })).status]).toEqual([path, 405])
    // Their addresses are pages of the app, if anything.
    expect(await (await fetch(`${base}/files/items`, { headers })).text()).toContain('<title>')
    expect(await (await fetch(`${base}/sharing`, { headers })).text()).toContain('<title>')
    expect(reached).toEqual([])
  })

  it('plays a song in parts', async () => {
    const headers = { cookie: await letIn(), range: 'bytes=2-4' }
    const answer = await fetch(`${base}/music/file/folk/a%20song.mp3`, { headers })
    expect(answer.status).toBe(206)
    expect(answer.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(await answer.text()).toBe('234')
  })

  it('leaves the folder it serves only by name', async () => {
    const status = await new Promise((done) => {
      const { port } = new URL(base)
      ask({ port, host: '127.0.0.1', path: '/..%2fsong.mp3' }, (r) => done(r.statusCode)).end()
    })
    expect(status).toBe(404)
  })
})

describe('syncing', () => {
  /** A device's own files, and one sync of them. */
  const device = async () => {
    const cookie = await letIn()
    const files = new Map<string, string>()
    let last = { commit: null as string | null, files: {} as Record<string, string> }
    const here = async <T>(work: () => Promise<T>) => {
      vi.stubGlobal('fetch', (path: string, init: RequestInit = {}) =>
        realFetch(base + path, { ...init, headers: { ...init.headers, cookie } }),
      )
      try {
        return await work()
      } finally {
        vi.stubGlobal('fetch', realFetch)
      }
    }
    return {
      files,
      here,
      remote: async () => (await here(() => hosts.connect('urdr:exchange', ''))).remote,
      sync: () =>
        here(async () => {
          const { remote } = await hosts.connect('urdr:exchange', '')
          const result = await sync({
            remote,
            branch: 'main',
            base: last,
            message: '',
            include: () => true,
            merge: ({ ours: a, theirs: b }) => ({ content: [a, b].toSorted().join('+') }),
            local: {
              read: async () => new Map(files),
              apply: async (changes) => {
                for (const { path, content } of changes)
                  if (content === null) files.delete(path)
                  else files.set(path, content)
              },
            },
          })
          last = result.base
          return result
        }),
    }
  }
  const realFetch = fetch
  // As a tablet sees it, not the desktop app.
  beforeEach(() => vi.stubGlobal('location', { protocol: 'https:' }))

  it('carries records, edits, deletions and merges between two devices', async () => {
    const [a, b] = [await device(), await device()]
    for (let i = 0; i < 30; i++) a.files.set(`items/${i}.json`, `"${i} é"`)
    await a.sync()
    await b.sync()
    expect(b.files).toEqual(a.files)

    a.files.set('items/1.json', 'a')
    b.files.set('items/1.json', 'b')
    b.files.delete('items/2.json')
    await a.sync()
    expect((await b.sync()).merged).toHaveLength(1)
    await a.sync()
    expect(a.files.get('items/1.json')).toBe('a+b')
    expect(a.files).toEqual(b.files)
    expect(a.files.size).toBe(29)
  })

  it('remembers them when the app is opened again, and refuses an edit made on an old version', async () => {
    const a = await device()
    a.files.set('items/1.json', '1')
    await a.sync()
    const again = new Exchange({
      folder: join(dir, 'data', 'exchange'),
      booksFolder: join(dir, 'books'),
    })
    const send = (body: unknown) =>
      again.serve(
        new Request('urdr://app/exchange/commit', {
          method: 'POST',
          headers: ours,
          body: JSON.stringify(body),
        }),
      )
    const changes = [{ path: 'items/2.json', content: '2' }]
    expect((await send({ parent: null, changes }))?.status).toBe(409)
    const head = await again.serve(new Request('urdr://app/exchange/head', { headers: ours }))
    const { head: parent } = (await head!.json()) as { head: string }
    const outside = [{ path: 'items/../../x.json', content: '2' }]
    expect((await send({ parent, changes: outside }))?.status).toBe(400)
    expect((await send({ parent, changes }))?.status).toBe(200)
  })

  it('reads ebooks from the folder, and puts new ones in it once', async () => {
    const a = await device()
    const remote = await a.remote()
    const { binary } = remote
    const name = 'A Book - Someone (epub-0123456789abcdef).epub'
    a.files.set('items/1.json', '1')
    await a.sync()
    await a.here(async () => {
      const before = await remote.head('main')
      const data = new Uint8Array([0, 255, 3]).buffer
      for (const title of [name, name.replace('A Book', 'Another name')]) {
        const blob = await binary!.store(data)
        await binary!.add({
          branch: 'main',
          parent: before!,
          message: '',
          files: [{ path: `books/${title}`, blob }],
        })
      }
      expect(await binary!.list('')).toEqual([{ path: `books/${name}`, blob: name, size: 3 }])
      expect(new Uint8Array(await binary!.read(name))).toEqual(new Uint8Array(data))
      // So the others are told that there's something new.
      expect(await remote.head('main')).not.toBe(before)
      const blob = await binary!.store(data)
      await expect(
        binary!.add({
          branch: 'main',
          parent: '',
          message: '',
          files: [{ path: 'books/../run (epub-0123456789abcdee).epub', blob }],
        }),
      ).rejects.toThrow('Not a list')
    })
    expect(await readdir(join(dir, 'books'))).toEqual([name])
  })
})

it('finds the address the private network gives this computer', async () => {
  const gone = Object.assign(new Error('gone'), { code: 'ENOENT' })
  expect((await privateNetwork(1, () => Promise.reject(gone))).installed).toBe(false)
  const answers = (status: unknown, serving = '') =>
    privateNetwork(47836, async (_, [what]) =>
      what === 'status' ? JSON.stringify(status) : serving,
    )
  expect(await answers({ BackendState: 'NeedsLogin' })).toMatchObject({ connected: false })
  const Self = { DNSName: 'desk.some-net.ts.net.' }
  expect(await answers({ BackendState: 'Running', Self }, '{}')).toEqual({
    installed: true,
    connected: true,
    address: 'https://desk.some-net.ts.net',
    ready: false,
  })
  const serving = '{"Web":{"x:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:47836"}}}}}'
  expect((await answers({ BackendState: 'Running', Self }, serving)).ready).toBe(true)
})
