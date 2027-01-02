import { execFile } from 'node:child_process'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeStream } from 'node:stream/web'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import type { Devices } from './devices.ts'
import { serveFile } from './files.ts'

/**
 * Urdr for the user's other devices: the app itself, and their library, ebooks, saved copies and
 * music. It listens on this computer only. A private network the user's devices share, such as
 * Tailscale, passes requests on to it, and gives it the HTTPS address a phone needs to install the
 * app. The network isn't trusted with anything: without the secret a device was let in with
 * (devices.ts) there is only the app, which is public anyway.
 */
export const PORT = 47836

const COOKIE = 'urdr-device'
/** As long as browsers keep a cookie for. It starts again with each visit. */
const YEAR = 400 * 24 * 60 * 60
const MB = 1024 * 1024

type Serve = (request: Request) => Promise<Response | null>

interface Options {
  devices: Devices
  /** The built app. */
  root: string
  port: number
  exchange: Serve
  music: Serve
  resources: Serve
  relay: Serve
}

/** What a device may ask of each part. Anything that acts on this computer itself is left out. */
const ALLOWED: { path: RegExp; methods: string[]; of: keyof Options; most?: number }[] = [
  { path: /^\/exchange\/upload$/, methods: ['PUT'], of: 'exchange', most: 2048 * MB },
  { path: /^\/exchange\//, methods: ['GET', 'POST'], of: 'exchange', most: 256 * MB },
  { path: /^\/music(\/tracks|\/file\/.+|\/cover\/.+)?$/, methods: ['GET'], of: 'music' },
  { path: /^\/music\/saved$/, methods: ['GET', 'PUT'], of: 'music', most: 16 * MB },
  { path: /^\/music\/listens$/, methods: ['GET', 'POST'], of: 'music', most: 16 * MB },
  { path: /^\/resources(\/[^/]+)?$/, methods: ['GET', 'HEAD'], of: 'resources' },
  { path: /^\/proxy\//, methods: ['GET'], of: 'relay' },
]

export class Share {
  private readonly options: Options
  private server: Server | undefined
  /** What's being answered from this computer's own files. */
  private readonly answering = new Set<Promise<unknown>>()
  error: string | undefined

  constructor(options: Options) {
    this.options = options
  }

  get on() {
    return this.server !== undefined
  }

  async start(): Promise<void> {
    if (this.server) return
    const server = createServer((req, res) => void this.answer(req, res))
    this.error = undefined
    try {
      await new Promise<void>((done, fail) => {
        server.once('error', fail)
        server.listen(this.options.port, '127.0.0.1', done)
      })
      this.server = server
    } catch (e) {
      this.error =
        (e as NodeJS.ErrnoException).code === 'EADDRINUSE'
          ? `Another program is using port ${this.options.port}, which Urdr shares from.`
          : (e as Error).message
    }
  }

  /** Cuts everyone off at once. Resolves when what they were having saved has been. */
  async stop() {
    const { server } = this
    this.server = undefined
    server?.close()
    server?.closeAllConnections()
    await Promise.allSettled(this.answering)
  }

  private async answer(req: IncomingMessage, res: ServerResponse) {
    try {
      const head = req.method === 'HEAD'
      const answer = this.respond(req)
      // Another site's answer, which only passes through, is no reason to wait.
      if (!req.url?.startsWith('/proxy/')) {
        this.answering.add(answer)
        const done = () => this.answering.delete(answer)
        answer.then(done, done)
      }
      await send(await answer, req, res, head)
    } catch (e) {
      if (e instanceof TooLarge) res.writeHead(413).end('Too large')
      // The other side going away in the middle, as a player does when it's moved, is no error.
      else if ((e as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') {
        console.error('Sharing:', e)
        if (!res.headersSent) res.writeHead(500)
      }
      res.end()
    }
  }

  private async respond(req: IncomingMessage): Promise<Response> {
    const { devices, root } = this.options
    const method = req.method ?? 'GET'
    const url = new URL(req.url ?? '/', 'http://urdr.invalid')
    const { pathname } = url
    // A page from elsewhere can't send this header without being allowed to first.
    const ours = req.headers['x-urdr'] === '1'

    if (pathname === '/device/pair' && method === 'POST') {
      if (!ours) return new Response('Forbidden', { status: 403 })
      const { code, name } = (await toRequest(req, url, MB).json()) as Record<string, unknown>
      const secret = await devices.letIn(String(code), String(name))
      if (!secret) return new Response('That isn’t the code, or it has run out.', { status: 403 })
      return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie(secret) } })
    }

    // The Music page has the same address as what it asks first.
    const rule =
      pathname === '/music' && !ours
        ? undefined
        : ALLOWED.find((r) => r.path.test(pathname) && r.methods.includes(method))
    if (rule) {
      const secret = secretOf(req)
      if (!(await devices.known(secret))) return new Response('Not let in', { status: 401 })
      // It was let go of while the device was being looked up.
      if (!this.server) return new Response('Closed', { status: 503 })
      const serve = this.options[rule.of] as Serve
      const response = await serve(toRequest(req, url, rule.most ?? 0))
      if (!response) return new Response('Not found', { status: 404 })
      if (pathname === '/exchange/head') response.headers.append('Set-Cookie', cookie(secret!))
      return response
    }
    if (method !== 'GET' && method !== 'HEAD')
      return new Response('Method not allowed', { status: 405 })
    if (/^\/(exchange|proxy|device|resources)(\/|$)/.test(pathname))
      return new Response('Not found', { status: 404 })
    return page(await serveFile(root, pathname), pathname)
  }
}

const cookie = (secret: string) =>
  `${COOKIE}=${secret}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Strict`

const secretOf = (req: IncomingMessage) =>
  new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1]

/** The app, told that it comes from the user's computer (src/fylgja/storage/computer.ts). */
async function page(response: Response, pathname: string): Promise<Response> {
  const { headers } = response
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Referrer-Policy', 'same-origin')
  headers.set(
    'Cache-Control',
    pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  )
  if (!headers.get('Content-Type')?.startsWith('text/html')) return response
  const html = (await response.text()).replace(
    '<head>',
    () => '<head>\n    <meta name="urdr-computer" content="1" />',
  )
  return new Response(html, { status: response.status, headers })
}

class TooLarge extends Error {}

function toRequest(req: IncomingMessage, url: URL, most: number): Request {
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers))
    if (typeof value === 'string' && name !== 'cookie') headers.set(name, value)
  const { method } = req
  if (method === 'GET' || method === 'HEAD') return new Request(url, { method, headers })
  let size = 0
  const counted = new Transform({
    transform(chunk: Buffer, _, done) {
      size += chunk.length
      if (size > most) done(new TooLarge())
      else done(null, chunk)
    },
  })
  pipeline(req, counted).catch(() => {}) // Whoever reads it hears of it too.
  const body = Readable.toWeb(counted) as unknown as BodyInit
  return new Request(url, { method, headers, body, duplex: 'half' } as RequestInit)
}

const zip = promisify(gzip)

async function send(from: Response, req: IncomingMessage, res: ServerResponse, head: boolean) {
  const headers: Record<string, string | string[]> = Object.fromEntries(from.headers)
  const cookies = from.headers.getSetCookie()
  if (cookies.length) headers['set-cookie'] = cookies
  headers['x-content-type-options'] = 'nosniff'
  if (!from.body || head) {
    await from.body?.cancel()
    res.writeHead(from.status, headers).end()
    return
  }
  // The list of songs alone is several megabytes, and a tenth of that zipped.
  const text = /^(text\/|application\/(json|manifest|wasm))|javascript|svg/.test(
    from.headers.get('content-type') ?? '',
  )
  if (text && from.status === 200 && /\bgzip\b/.test(String(req.headers['accept-encoding']))) {
    const body = await zip(new Uint8Array(await from.arrayBuffer()))
    delete headers['content-length']
    res.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'Accept-Encoding' })
    res.end(body)
    return
  }
  res.writeHead(from.status, headers)
  await pipeline(Readable.fromWeb(from.body as NodeStream), res)
}

const run = promisify(execFile)
/** On Windows and Macs it isn't always on the path. */
const TAILSCALE = [
  'tailscale',
  'C:\\Program Files\\Tailscale\\tailscale.exe',
  '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
]

export interface PrivateNetwork {
  /** Whether Tailscale is on this computer, and signed in. */
  installed: boolean
  connected: boolean
  /** Where the user's devices find Urdr. */
  address?: string
  /** Whether that address leads here yet. */
  ready: boolean
}

/** Looks at the private network, without changing anything about it. */
export async function privateNetwork(
  port: number,
  ask = async (program: string, args: string[]) =>
    (await run(program, args, { timeout: 4000, windowsHide: true })).stdout,
): Promise<PrivateNetwork> {
  for (const program of TAILSCALE) {
    let status: { BackendState?: string; Self?: { DNSName?: string } }
    try {
      status = JSON.parse(await ask(program, ['status', '--json'])) as typeof status
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue
      return { installed: true, connected: false, ready: false }
    }
    const name = status.Self?.DNSName?.replace(/\.$/, '')
    if (status.BackendState !== 'Running' || !name)
      return { installed: true, connected: false, ready: false }
    const serving = await ask(program, ['serve', 'status', '--json']).catch(() => '')
    return {
      installed: true,
      connected: true,
      address: `https://${name}`,
      ready: new RegExp(`(127\\.0\\.0\\.1|localhost):${port}\\b`).test(serving),
    }
  }
  return { installed: false, connected: false, ready: false }
}

/** What the desktop app's own page asks, to show and change all this. Null for any other path. */
export async function serveSharing(
  request: Request,
  share: Share,
  devices: Devices,
  port: number,
  /** Whether there's something to go on sharing when Urdr is closed. */
  canGoOn: () => boolean = () => false,
): Promise<Response | null> {
  const { pathname } = new URL(request.url)
  const [, top, what, id, ...rest] = pathname.split('/')
  if (top !== 'sharing') return null
  if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
  if (rest.length) return new Response('Not found', { status: 404 })
  const status = async () =>
    Response.json({
      on: share.on,
      error: share.error,
      port,
      devices: await devices.list(),
      whenClosed: canGoOn() ? await devices.sharesWhenClosed() : null,
      network: await privateNetwork(port),
    })
  switch (`${request.method} ${what ?? ''}`) {
    case 'GET ':
      return status()
    case 'POST on':
      await share.start()
      if (share.on) await devices.turn(true)
      return status()
    case 'POST off':
      share.stop()
      await devices.turn(false)
      return status()
    case 'POST when-closed':
      if (id !== 'on' && id !== 'off') break
      await devices.setOnlyOpen(id === 'off')
      return status()
    case 'POST code':
      return Response.json(devices.newCode())
    case 'DELETE devices':
      await devices.remove(id ?? '')
      return status()
  }
  return new Response('Not found', { status: 404 })
}
