import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'

// Set here because Windows takes file types from the registry, where any program can change them.
const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

/** Serves the built app from `root`. A path that isn't a file is a page of the app. */
export async function serveFile(root: string, pathname: string): Promise<Response> {
  let path: string
  try {
    path = resolve(join(root, decodeURIComponent(pathname)))
  } catch {
    return new Response('Bad request', { status: 400 })
  }
  if (path !== resolve(root) && !path.startsWith(resolve(root) + sep))
    return new Response('Not found', { status: 404 })
  const type = extname(path).toLowerCase()
  const file = type ? path : join(root, 'index.html')
  try {
    return new Response(new Uint8Array(await readFile(file)), {
      headers: {
        'Content-Type': TYPES[type || '.html'] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}
