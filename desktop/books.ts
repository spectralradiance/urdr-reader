import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream as NodeStream } from 'node:stream/web'

/** A plain file name of a kind the reader opens: no folders, nothing hidden. */
export const isBook = (name: string) =>
  /^[^./\\:*?"<>|][^/\\:*?"<>|]*\.(epub|pdf|md|markdown|txt)$/i.test(name) && name.length < 250

/**
 * The user's ebooks as ordinary files in one folder. The page asks for them at /book-files:
 *
 * - GET /book-files lists them; GET, PUT and DELETE /book-files/<name> read, write and remove one.
 * - POST /book-files/<name> renames one to the (encoded) name in its `x-urdr-name` header.
 *
 * A removed file goes to the recycle bin. Returns null for a path that isn't one of these.
 */
export async function serveBooks(
  folder: string,
  request: Request,
  trash: (path: string) => Promise<void>,
): Promise<Response | null> {
  const [, top, encoded, ...rest] = new URL(request.url).pathname.split('/')
  if (top !== 'book-files') return null
  if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
  try {
    if (encoded === undefined) {
      if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 })
      return Response.json(await listBooks(folder))
    }
    const name = decodeURIComponent(encoded)
    if (rest.length || !isBook(name)) return new Response('Not found', { status: 404 })
    const path = join(folder, name)
    switch (request.method) {
      case 'GET': {
        const { size } = await stat(path)
        const body = Readable.toWeb(createReadStream(path)) as unknown as BodyInit
        return new Response(body, { headers: { 'Content-Length': String(size) } })
      }
      case 'PUT': {
        await mkdir(folder, { recursive: true })
        // Written beside it and then swapped in, so a crash never leaves half a book.
        const temporary = join(folder, `.${name}.tmp`)
        try {
          const body = request.body ?? new Blob([]).stream()
          await pipeline(Readable.fromWeb(body as NodeStream), createWriteStream(temporary))
          await rename(temporary, path)
        } catch (e) {
          await rm(temporary, { force: true })
          throw e
        }
        break
      }
      case 'POST': {
        const next = decodeURIComponent(request.headers.get('x-urdr-name') ?? '')
        if (!isBook(next)) return new Response('Bad name', { status: 400 })
        if ((await listBooks(folder)).some((f) => f.name.toLowerCase() === next.toLowerCase()))
          return new Response('That name is taken', { status: 409 })
        await rename(path, join(folder, next))
        break
      }
      case 'DELETE':
        await trash(path)
        break
      default:
        return new Response('Method not allowed', { status: 405 })
    }
    return new Response(null, { status: 204 })
  } catch (e) {
    console.error('Books folder:', e)
    const gone = (e as NodeJS.ErrnoException).code === 'ENOENT'
    return new Response(e instanceof Error ? e.message : String(e), { status: gone ? 404 : 500 })
  }
}

export async function listBooks(folder: string): Promise<{ name: string; size: number }[]> {
  let names: string[]
  try {
    names = (await readdir(folder, { withFileTypes: true }))
      .filter((f) => f.isFile() && isBook(f.name))
      .map((f) => f.name)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw e
  }
  return Promise.all(
    names.map(async (name) => ({ name, size: (await stat(join(folder, name))).size })),
  )
}
