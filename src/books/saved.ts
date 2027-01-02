// Copies of essays, talks and the like in the library's `resources` folder, which the desktop app
// serves. The reader opens them where they are: they aren't on the shelf, or sent anywhere.

import type { FileSource } from './types.ts'

const PREFIX = 'saved-'

/** The kinds the reader shows itself. Anything else opens in the user's own program for it. */
const KINDS: Record<string, FileSource['name']> = { pdf: 'PDF', md: 'Markdown', txt: 'Text' }

export const kindOfCopy = (name: string): FileSource['name'] | undefined =>
  KINDS[name.split('.').pop()!.toLowerCase()]

/** The reader's ID for a copy: its file name, spelled so that it can be part of an address. */
export const savedCopyId = (name: string) =>
  PREFIX +
  btoa(String.fromCharCode(...new TextEncoder().encode(name)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

export const isSavedCopy = (id: string) => id.startsWith(PREFIX)

export function savedCopyName(id: string): string {
  const letters = atob(id.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/'))
  return new TextDecoder().decode(Uint8Array.from(letters, (c) => c.charCodeAt(0)))
}

const addressOf = (id: string) => `/resources/${encodeURIComponent(savedCopyName(id))}`

async function ask(id: string, method: string, signal?: AbortSignal) {
  const name = savedCopyName(id)
  const response = await fetch(addressOf(id), {
    method,
    headers: { 'x-urdr': '1' },
    signal,
  })
  if (response.ok) return response
  throw new Error(
    response.status === 404
      ? `“${name}” isn’t in the library’s resources folder`
      : `“${name}” couldn’t be opened (${response.status})`,
  )
}

/** What the service worker kept of them (pwa/sw.js, COMPUTER). */
export async function forgetSavedFiles(ids: readonly string[]) {
  if (!('caches' in globalThis)) return
  const cache = await caches.open('urdr-computer')
  for (const id of ids) await cache.delete(addressOf(id), { ignoreVary: true })
}

export const savedCopyFile = async (id: string) => (await ask(id, 'GET')).blob()

/**
 * Changes when the file does, so a copy replaced by a better one is read again. Null when the
 * computer it's on can't be reached, as from a tablet that's away from it.
 */
export async function savedCopyStamp(id: string, patience: number): Promise<string | null> {
  const answer = await ask(id, 'HEAD', AbortSignal.timeout(patience)).catch((e: unknown) => {
    if (e instanceof TypeError || (e instanceof DOMException && e.name === 'TimeoutError'))
      return null
    throw e
  })
  if (!answer) return null
  const { headers } = answer
  return `${headers.get('content-length')} ${headers.get('last-modified')}`
}
