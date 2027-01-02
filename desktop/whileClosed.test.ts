import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { foldersOf } from './folders.ts'
import { Music } from './music.ts'
import { pause, Place } from './place.ts'
import { serveSharing } from './share.ts'
import { sharingOf } from './sharing.ts'
import { shareWhileClosed } from './whileClosed.ts'

let dir: string
let port: number
let base: string
let cookie: string
let background: ReturnType<typeof shareWhileClosed> | undefined
const places: Place[] = []
const folders = () => foldersOf({ appData: dir, documents: dir, music: dir })

const freePort = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const found = (s.address() as AddressInfo).port
      s.close(() => done(found))
    })
  })

/** Urdr's window, as far as sharing goes: what main.ts does when it's opened and closed. */
async function openUrdr() {
  const place = new Place(folders().userData)
  places.push(place)
  await place.hold('mine')
  const music = new Music({
    indexFile: join(dir, 'music-index.json'),
    defaultFolder: dir,
    libraryFolder: folders().library,
    chooseFolder: async () => undefined,
  })
  const parts = sharingOf(folders(), join(dir, 'dist'), music)
  if (await parts.devices.isOn()) await parts.share.start()
  return {
    ...parts,
    place,
    close: async () => {
      await parts.share.stop()
      await place.leave()
    },
  }
}

const ours = () => ({ 'x-urdr': '1', cookie })
const head = async () =>
  ((await (await fetch(`${base}/exchange/head`, { headers: ours() })).json()) as { head: string })
    .head
const commit = async (parent: string | null, name: string) => {
  const response = await fetch(`${base}/exchange/commit`, {
    method: 'POST',
    headers: ours(),
    body: JSON.stringify({ parent, changes: [{ path: `items/${name}.json`, content: name }] }),
  })
  return { status: response.status, body: await response.text() }
}
const tree = async () => {
  const at = encodeURIComponent(await head())
  const response = await fetch(`${base}/exchange/tree?at=${at}`, { headers: ours() })
  return Object.keys((await response.json()) as object).toSorted()
}
/** Whether the door is open at all. */
const answers = () =>
  fetch(`${base}/index.html`).then(
    (r) => r.ok,
    () => false,
  )
const until = (what: () => Promise<boolean>) =>
  vi.waitFor(async () => expect(await what()).toBe(true), { timeout: 8000, interval: 25 })

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'urdr-closed-'))
  port = await freePort()
  base = `http://127.0.0.1:${port}`
  vi.stubEnv('URDR_USER_DATA', dir)
  vi.stubEnv('URDR_SHARE_PORT', String(port))
  await mkdir(join(dir, 'dist'))
  await writeFile(join(dir, 'dist', 'index.html'), '<head></head>')
  // Turned on, and one device let in, before Urdr was closed.
  const urdr = await openUrdr()
  await urdr.devices.turn(true)
  cookie = `urdr-device=${await urdr.devices.letIn(urdr.devices.newCode().code, 'Tablet')}`
  await urdr.close()
})
afterEach(async () => {
  for (const place of places.splice(0)) await place.leave()
  await background?.end()
  background = undefined
  vi.unstubAllEnvs()
  await rm(dir, { recursive: true, force: true, maxRetries: 5 })
})

it('shares while Urdr is closed, and each goes on from what the other was sent', async () => {
  background = shareWhileClosed(folders(), join(dir, 'dist'))
  await until(answers)
  expect((await commit(null, 'closed')).status).toBe(200)

  const urdr = await openUrdr()
  expect(urdr.share.error).toBeUndefined()
  expect(await tree()).toEqual(['items/closed.json'])
  const before = await head()
  expect((await commit(before, 'open')).status).toBe(200)
  await until(async () => urdr.place.awaited)
  await urdr.close()

  await until(answers)
  expect(await tree()).toEqual(['items/closed.json', 'items/open.json'])
  // Made from before the other's: it's told to look again, not taken.
  expect((await commit(before, 'late')).status).toBe(409)
})

it('hands over whole while devices are sending', async () => {
  background = shareWhileClosed(folders(), join(dir, 'dist'))
  await until(answers)
  const kept: string[] = []
  let sending = true
  const device = async (name: string) => {
    for (let i = 0; sending; i++)
      try {
        const { status } = await commit((await head()) ?? null, `${name}-${i}`)
        if (status === 200) kept.push(`items/${name}-${i}.json`)
      } catch {
        await pause(5) // Cut off, as when a computer goes to sleep.
      }
  }
  const devices = [device('a'), device('b')]
  for (let i = 0; i < 4; i++) {
    await pause(150)
    const urdr = await openUrdr()
    await pause(150)
    await until(async () => urdr.place.awaited)
    await urdr.close()
    await until(answers)
  }
  sending = false
  await Promise.all(devices)
  expect(kept.length).toBeGreaterThan(8)
  // Nothing a device was told is saved has gone.
  const there = new Set(await tree())
  expect(kept.filter((path) => !there.has(path))).toEqual([])
})

it('lets go although a device is in the middle of sending a book', async () => {
  background = shareWhileClosed(folders(), join(dir, 'dist'))
  await until(answers)
  const sending = request(`${base}/exchange/upload`, { method: 'PUT', headers: ours() })
  const cut = new Promise((done) => sending.on('error', done))
  sending.write('the first part')
  await pause(200)
  const urdr = await openUrdr()
  await cut
  expect(urdr.share.on).toBe(true)
})

it('shares nothing when it’s off, or only for while Urdr is open', async () => {
  const urdr = await openUrdr()
  background = shareWhileClosed(folders(), join(dir, 'dist'), 20)
  await until(async () => urdr.place.awaited)
  const ask = async (path: string, method = 'POST') =>
    (await (await serveSharing(
      new Request(`http://app/sharing${path}`, { method, headers: { 'x-urdr': '1' } }),
      urdr.share,
      urdr.devices,
      port,
      () => urdr.place.awaited,
    ))!.json()) as { whenClosed: boolean | null }
  expect((await ask('', 'GET')).whenClosed).toBe(true)
  expect((await ask('/when-closed/off')).whenClosed).toBe(false)
  await urdr.close()
  await pause(400)
  expect(await answers()).toBe(false)

  const again = await openUrdr()
  await again.devices.setOnlyOpen(false)
  await again.devices.turn(false)
  await until(async () => again.place.awaited)
  await again.close()
  await pause(400)
  expect(await answers()).toBe(false)
})

it('waits for the port when something else has it', async () => {
  const other = createServer().listen(port, '127.0.0.1')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  background = shareWhileClosed(folders(), join(dir, 'dist'), 20)
  await pause(200)
  await new Promise((done) => other.close(done))
  await until(answers)
})

it('takes over from a program that was killed', async () => {
  const code = `import { Place } from './desktop/place.ts'
await new Place(process.argv[1]).hold('mine'); console.log('held'); setInterval(() => {}, 1000)`
  const killed = spawn(process.execPath, ['--input-type=module', '-e', code, dir], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise((done) => killed.stdout.once('data', done))
  background = shareWhileClosed(folders(), join(dir, 'dist'))
  await pause(300)
  expect(await answers()).toBe(false)
  killed.kill('SIGKILL')
  await until(answers)
  expect(JSON.parse(await readFile(join(dir, 'devices.json'), 'utf8'))).toMatchObject({ on: true })
})
