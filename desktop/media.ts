import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'

/** What Chromium can play. */
export const TYPES: Record<string, string> = {
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.oga': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
}

/** The bytes a Range header asks for: null without one, 'invalid' when they aren't in the file. */
export function byteRange(
  header: string | null,
  size: number,
): { start: number; end: number } | 'invalid' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!m || (!m[1] && !m[2])) return null
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  return start > end || start >= size ? 'invalid' : { start, end }
}

/** A sound file, or the part of it that's asked for, which is how a player moves about in one. */
export async function playFile(path: string, request: Request): Promise<Response> {
  const { size } = await stat(path)
  const headers: Record<string, string> = {
    'Content-Type': TYPES[extname(path).toLowerCase()],
    'Accept-Ranges': 'bytes',
  }
  const part = byteRange(request.headers.get('range'), size)
  if (part === 'invalid')
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  const { start, end } = part ?? { start: 0, end: size - 1 }
  headers['Content-Length'] = String(end - start + 1)
  if (part) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  const body = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream
  return new Response(body, { status: part ? 206 : 200, headers })
}
