import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { Readable } from 'node:stream'
import { playFile, TYPES } from './media.ts'

/** Documents only: a synced library could name any file, and a program would be run. */
const NAME = /^[^\\/:*?"<>|]+\.(pdf|md|txt|epub|docx|odt|rtf|jpe?g|png|webp|mp3|m4a|mp4)$/i
/** When each word of a recording is said, beside the text of the same name. */
const WORDS = /^[^\\/:*?"<>|]+\.words\.json$/i

/**
 * A copy the user saved in the library's `resources` folder. GET /resources/<name> gives it to the
 * reader; POST opens it in whatever program they use for it. GET /resources names the texts that
 * have a recording to follow. Returns null for any other path.
 */
export async function openResource(
  folder: string,
  request: Request,
  open: (path: string) => Promise<string>,
): Promise<Response | null> {
  const { pathname } = new URL(request.url)
  if (pathname !== '/resources' && !pathname.startsWith('/resources/')) return null
  const ours = request.headers.get('x-urdr') === '1'
  if (pathname === '/resources') {
    if (!ours) return new Response('Forbidden', { status: 403 })
    const names = await readdir(folder).catch(() => [])
    return Response.json(
      names.flatMap((n) => (WORDS.test(n) ? [n.replace(/\.words\.json$/i, '')] : [])),
    )
  }
  if (!['GET', 'HEAD', 'POST'].includes(request.method))
    return new Response('Method not allowed', { status: 405 })
  let name: string
  try {
    name = decodeURIComponent(pathname.slice('/resources/'.length))
  } catch {
    return new Response('Not found', { status: 404 })
  }
  // The page's own <audio> asks for these, and can't send a header.
  const sound = extname(name).toLowerCase() in TYPES && request.method === 'GET'
  if (!ours && !sound) return new Response('Forbidden', { status: 403 })
  if (!NAME.test(name) && !(WORDS.test(name) && request.method !== 'POST'))
    return new Response('Not found', { status: 404 })
  const path = join(folder, name)
  const there = await stat(path).catch(() => null)
  if (!there?.isFile()) return new Response(`${name} isn’t in ${folder}`, { status: 404 })
  if (sound) return playFile(path, request)
  if (request.method !== 'POST') {
    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(there.size),
      'Last-Modified': there.mtime.toUTCString(),
    }
    const body = request.method === 'GET' ? Readable.toWeb(createReadStream(path)) : null
    return new Response(body as BodyInit | null, { headers })
  }
  const problem = await open(path)
  return new Response(problem || null, { status: problem ? 500 : 204 })
}
