import { mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

const DIRS = ['items', 'people', 'fields', 'goals', 'articles', 'readings', 'lists']
const NAME = /^[\w-]+\.json$/

/**
 * The library as ordinary files in a folder of the user's. The page asks for them at /files:
 *
 * - GET /files says where the folder is and whether it's there; POST /files makes it.
 * - GET /files/items gives every file in `items`, by name.
 * - PUT and DELETE /files/items/<name> write and remove one.
 *
 * Returns null for a path that isn't one of these. Nothing outside those folders can be
 * reached.
 */
export async function serveLibrary(folder: string, request: Request): Promise<Response | null> {
  const [, top, dir, name, ...rest] = new URL(request.url).pathname.split('/')
  if (top !== 'files') return null
  // A page from elsewhere can't send this header without being allowed to first.
  if (request.headers.get('x-urdr') !== '1')
    // Reloading the Library page asks for this too, as it has the same address.
    return dir === undefined && request.method === 'GET'
      ? null
      : new Response('Forbidden', { status: 403 })
  const { method } = request
  try {
    if (dir === undefined) {
      if (method === 'POST') await mkdir(folder, { recursive: true })
      else if (method !== 'GET') return new Response('Method not allowed', { status: 405 })
      return Response.json({ folder, exists: await isFolder(folder) })
    }
    if (!DIRS.includes(dir) || rest.length || (name !== undefined && !NAME.test(name)))
      return new Response('Not found', { status: 404 })
    if (name === undefined) {
      if (method !== 'GET') return new Response('Method not allowed', { status: 405 })
      return Response.json(await readAll(join(folder, dir)))
    }
    if (method === 'PUT') await replace(join(folder, dir), name, await request.text())
    else if (method === 'DELETE') await rm(join(folder, dir, name), { force: true })
    else return new Response('Method not allowed', { status: 405 })
    return new Response(null, { status: 204 })
  } catch (e) {
    console.error('Library folder:', e)
    return new Response(e instanceof Error ? e.message : String(e), { status: 500 })
  }
}

const isFolder = (path: string) =>
  stat(path).then(
    (s) => s.isDirectory(),
    () => false,
  )

async function readAll(dir: string): Promise<Record<string, string>> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw e
  }
  const files = names.filter((n) => NAME.test(n))
  const out: Record<string, string> = {}
  for (let i = 0; i < files.length; i += 50)
    await Promise.all(
      files.slice(i, i + 50).map(async (n) => (out[n] = await readFile(join(dir, n), 'utf8'))),
    )
  return out
}

/** Writes beside the old file and then swaps, so a crash never leaves half a file. */
export async function replace(dir: string, name: string, text: string) {
  await mkdir(dir, { recursive: true })
  const temporary = join(dir, `.${name}.tmp`)
  const file = await open(temporary, 'w')
  try {
    await file.writeFile(text, 'utf8')
    await file.sync()
  } finally {
    await file.close()
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(temporary, join(dir, name))
    } catch (e) {
      // On Windows, a virus scanner or a backup can hold the old file for a moment.
      const code = (e as NodeJS.ErrnoException).code ?? ''
      if (attempt === 8 || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) throw e
      await new Promise((done) => setTimeout(done, 25 * 2 ** attempt))
    }
  }
}
