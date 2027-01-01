import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeStream } from 'node:stream/web'
import { namedBook } from '../src/books/bookFolder.ts'
import { isBook, listBooks } from './books.ts'
import { replace } from './library.ts'

/** As desktop/library.ts allows: a name from another device must not reach anything else. */
const RECORD = /^(items|people|fields|goals|articles|readings|lists)\/[\w-]+\.json$/
const BLOB = /^[0-9a-f]{40}$/
const KEEP_MS = 90 * 24 * 60 * 60_000
/** Trees remembered for a device that read the head just before another sent something. */
const RECENT = 20

interface State {
  v: 1
  /** Changes with every commit. */
  commit: string
  /** Path to blob ID, as Git names blobs. */
  files: Record<string, string>
}

interface Options {
  /** App data: the records as last agreed on, and earlier versions of them to merge with. */
  folder: string
  booksFolder: string
}

/**
 * Where the user's devices meet, when they sync with this computer and nothing else. Each of them,
 * this computer's own window included, syncs with it as with a repository, so no device ever writes
 * into another's open library: edits made on both are merged as they are with any other host
 * (src/fylgja/sync/exchange.ts is the other side of this).
 *
 * Ebooks aren't copied here. They're read from the user's books folder and put straight into it.
 *
 * - GET /exchange/head; GET /exchange/tree?at=<head>; POST /exchange/blobs with a list of IDs.
 * - POST /exchange/commit with { parent, changes } answers 409 if something came in meanwhile.
 * - GET /exchange/books; GET /exchange/book/<name>; PUT /exchange/upload answers with an ID, which
 *   POST /exchange/books puts in the folder under a name.
 */
export class Exchange {
  private readonly options: Options
  private loading: Promise<State | null> | undefined
  private state: State | null = null
  private readonly recent = new Map<string, State['files']>()
  private turn: Promise<unknown> = Promise.resolve()

  constructor(options: Options) {
    this.options = options
  }

  async serve(request: Request): Promise<Response | null> {
    const { pathname, searchParams } = new URL(request.url)
    const [, top, what, encoded, ...rest] = pathname.split('/')
    if (top !== 'exchange') return null
    if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
    if (rest.length || (encoded !== undefined && what !== 'book'))
      return new Response('Not found', { status: 404 })
    try {
      await (this.loading ??= this.load())
      switch (`${request.method} ${what}`) {
        case 'GET head':
          return Response.json({ head: await this.head() })
        case 'GET tree': {
          const at = (searchParams.get('at') ?? '').split('.')[0]
          const files = this.recent.get(at)
          return files ? Response.json(files) : changed()
        }
        case 'POST blobs':
          return Response.json(await this.read(await request.json()))
        case 'POST commit':
          return await this.inTurn(async () => this.commit(await request.json()))
        case 'GET books':
          return Response.json(await this.books())
        case 'GET book':
          return await this.book(decodeURIComponent(encoded ?? ''))
        case 'PUT upload':
          return Response.json({ id: await this.upload(request) })
        case 'POST books':
          return await this.inTurn(async () => this.add(await request.json()))
      }
      return new Response('Not found', { status: 404 })
    } catch (e) {
      console.error('Exchange:', e)
      return new Response(e instanceof Error ? e.message : String(e), { status: 500 })
    }
  }

  /** One change at a time, or two devices could both build on the same version. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const done = this.turn.then(work)
    this.turn = done.catch(() => {})
    return done
  }

  private get blobs() {
    return join(this.options.folder, 'blobs')
  }
  private get uploads() {
    return join(this.options.folder, 'uploads')
  }

  private async load(): Promise<State | null> {
    try {
      this.state = JSON.parse(
        await readFile(join(this.options.folder, 'state.json'), 'utf8'),
      ) as State
      this.recent.set(this.state.commit, this.state.files)
    } catch (e) {
      // Any other trouble must not look like an exchange with nothing in it.
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.loading = undefined
        throw e
      }
    }
    await rm(this.uploads, { recursive: true, force: true })
    void this.prune().catch((e: unknown) => console.warn('Old versions stay for now', e))
    return this.state
  }

  /** Versions nobody has any more, once a device that was away has had time to come back. */
  private async prune() {
    const used = new Set(Object.values(this.state?.files ?? {}))
    for (const name of await readdir(this.blobs).catch(() => [])) {
      if (used.has(name)) continue
      const path = join(this.blobs, name)
      if (Date.now() - (await stat(path)).mtimeMs > KEEP_MS) await rm(path, { force: true })
    }
  }

  /** The records' version and the ebooks' together, so either changing is noticed. */
  private async head(): Promise<string | null> {
    if (!this.state) return null
    const books = await listBooks(this.options.booksFolder)
    const names = books.map((b) => `${b.name}\n${b.size}`).toSorted()
    const mark = createHash('sha256').update(names.join('\n')).digest('hex').slice(0, 12)
    return `${this.state.commit}.${mark}`
  }

  private async read(ids: unknown): Promise<Record<string, string>> {
    const out: Record<string, string> = {}
    if (Array.isArray(ids))
      for (const id of ids.slice(0, 1000)) {
        if (typeof id !== 'string' || !BLOB.test(id)) continue
        // One that's gone is left out, and the device says so if it can't do without it.
        const text = await readFile(join(this.blobs, id), 'utf8').catch(() => null)
        if (text !== null) out[id] = text
      }
    return out
  }

  private async commit(body: unknown): Promise<Response> {
    const { parent, changes } = body as {
      parent: string | null
      changes: { path: string; content: string | null }[]
    }
    if ((parent?.split('.')[0] ?? null) !== (this.state?.commit ?? null)) return changed()
    if (
      !Array.isArray(changes) ||
      !changes.every(
        (c) => RECORD.test(c.path) && (c.content === null || typeof c.content === 'string'),
      )
    )
      return new Response('Not a list of records', { status: 400 })

    await mkdir(this.blobs, { recursive: true })
    const files = { ...this.state?.files }
    for (const { path, content } of changes) {
      if (content === null) {
        delete files[path]
        continue
      }
      const id = gitBlob(content)
      // `wx`: a version that's already there is the same text.
      await writeFile(join(this.blobs, id), content, { flag: 'wx' }).catch(
        (e: NodeJS.ErrnoException) => {
          if (e.code !== 'EEXIST') throw e
        },
      )
      files[path] = id
    }
    const state: State = { v: 1, commit: randomUUID(), files }
    await replace(this.options.folder, 'state.json', JSON.stringify(state))
    this.state = state
    this.recent.set(state.commit, files)
    if (this.recent.size > RECENT) this.recent.delete(this.recent.keys().next().value!)
    return Response.json({ head: await this.head() })
  }

  // ---- Ebooks ----

  private async books() {
    const books = await listBooks(this.options.booksFolder)
    return books
      .filter(({ name }) => namedBook(name))
      .map(({ name, size }) => ({ path: `books/${name}`, blob: name, size }))
  }

  private async book(name: string): Promise<Response> {
    const path = join(this.options.booksFolder, name)
    const there = isBook(name) ? await stat(path).catch(() => null) : null
    if (!there?.isFile()) return new Response('Not found', { status: 404 })
    const body = Readable.toWeb(createReadStream(path)) as unknown as BodyInit
    return new Response(body, { headers: { 'Content-Length': String(there.size) } })
  }

  private async upload(request: Request): Promise<string> {
    await mkdir(this.uploads, { recursive: true })
    const id = randomUUID()
    const path = join(this.uploads, id)
    try {
      const body = request.body ?? new Blob([]).stream()
      await pipeline(Readable.fromWeb(body as NodeStream), createWriteStream(path))
    } catch (e) {
      await rm(path, { force: true })
      throw e
    }
    return id
  }

  private async add(body: unknown): Promise<Response> {
    const files = body as { path: string; blob: string }[]
    const named = (path: string) => {
      const name = /^books\/(.+)$/.exec(path)?.[1] ?? ''
      return isBook(name) && namedBook(name) ? name : null
    }
    if (
      !Array.isArray(files) ||
      !files.every((f) => named(String(f.path)) && /^[0-9a-f-]{36}$/.test(String(f.blob)))
    )
      return new Response('Not a list of ebooks', { status: 400 })
    const { booksFolder } = this.options
    await mkdir(booksFolder, { recursive: true })
    const has = new Set((await listBooks(booksFolder)).flatMap((b) => namedBook(b.name)?.id ?? []))
    for (const { path, blob } of files) {
      const name = named(path)!
      const from = join(this.uploads, blob)
      const { id } = namedBook(name)!
      if (!has.has(id)) {
        // Copied beside it and then swapped in, as the two folders may be on different disks.
        const temporary = join(booksFolder, `.${name}.tmp`)
        await copyFile(from, temporary)
        await rename(temporary, join(booksFolder, name))
        has.add(id)
      }
      await rm(from, { force: true })
    }
    return Response.json({ head: await this.head() })
  }
}

const changed = () => new Response('Something else came in first', { status: 409 })

const gitBlob = (text: string) => {
  const bytes = Buffer.from(text, 'utf8')
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
}
