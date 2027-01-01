// Lets the site open without a connection, which also makes it installable. The build fills in
// the app's own files (pwa/plugin.ts). The library and the user's books aren't here: they're in the
// browser's file storage and IndexedDB, which this never touches.

/* global __VERSION__, __FILES__ */
const PREFIX = 'urdr-app-'
const APP = PREFIX + __VERSION__
/** Project Gutenberg books that have been opened. */
const BOOKS = 'urdr-books'
/** Songs the user downloaded from their computer (src/features/music/downloads.ts). */
const SONGS = 'urdr-songs'
/** What else the computer last answered, for when it can't be reached: lists, and copies read. */
const COMPUTER = 'urdr-computer'
/** How long a page waits for a poor connection before the copy on the device is used. */
const PATIENCE = 4000
/** The user's own computer is near, or else asleep, and then it doesn't answer at all. */
const PATIENCE_AT_HOME = 1500

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP)
      // Past the browser's own cache, which may hold an older index.html.
      .then((cache) => Promise.all(__FILES__.map((f) => fresh(cache, f))))
      .then(() => self.skipWaiting()),
  )
})

/**
 * The site answers a missing file with its page, as it can for a moment while a new version goes
 * up. Kept as the styles, that page would leave the app unstyled, so the install stops instead and
 * the browser tries again the next time the app is opened.
 */
const isPage = (response) => (response.headers.get('content-type') ?? '').includes('text/html')

async function fresh(cache, path) {
  const response = await fetch(new Request(path, { cache: 'reload' }))
  if (!response.ok || (path !== '/' && isPage(response))) throw new Error(`No ${path} yet`)
  await cache.put(path, response)
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => {
        // The version before this one stays, for pages still open that load part of it later.
        const others = names.filter((n) => n.startsWith(PREFIX) && n !== APP)
        return Promise.all(others.slice(0, -1).map((n) => caches.delete(n)))
      })
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  if (/^\/(proxy|exchange|device)\//.test(url.pathname)) return
  // Only when the user's own computer serves this (desktop/share.ts); the website has none of it.
  if (/^\/music\/(file|cover)\//.test(url.pathname)) return event.respondWith(song(request))
  if (/^\/(music|resources)(\/|$)/.test(url.pathname) && request.mode !== 'navigate') {
    // A recording is fetched in parts as it plays, and never whole.
    if (request.headers.get('x-urdr') === '1') event.respondWith(fromComputer(event))
    return
  }
  // Newest first, so an update is used as soon as there's a connection to get it with.
  if (request.mode === 'navigate') event.respondWith(page(request))
  else if (url.pathname.startsWith('/library/')) event.respondWith(book(event))
  else event.respondWith(file(event))
})

/** A file's name changes with its contents (or it's an icon), so a kept copy is never out of date. */
async function file(event) {
  const kept = await caches.match(event.request)
  if (kept && !isPage(kept)) return kept
  const response = await fetch(event.request)
  if (
    response.ok &&
    !isPage(response) &&
    new URL(event.request.url).pathname.startsWith('/assets/')
  )
    event.waitUntil(keep(APP, event.request, response.clone()))
  return response
}

async function page(request) {
  try {
    const response = await soon(fetch(request))
    if (response.ok) return response
    throw new Error(String(response.status))
  } catch {
    const cache = await caches.open(APP)
    return (await cache.match('/')) ?? fetch(request)
  }
}

const book = (event) => newest(event, BOOKS)
const fromComputer = (event) => newest(event, COMPUTER)

/** A downloaded song or its cover, or else the computer's. */
async function song(request) {
  const kept = await (await caches.open(SONGS)).match(request.url)
  return kept ? part(kept, request.headers.get('range')) : fetch(request)
}

/** The bytes a player asks for, which is how it moves about in a song. */
async function part(response, range) {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? []
  if (!from && !to) return response
  const data = await response.blob()
  const start = from ? Number(from) : Math.max(0, data.size - Number(to))
  const end = from && to ? Math.min(Number(to), data.size - 1) : data.size - 1
  if (start > end)
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${data.size}` },
    })
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? 'audio/mpeg',
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${data.size}`,
      'Accept-Ranges': 'bytes',
    },
  })
}

/** What's there now, or what it was last time when that can't be had soon. */
async function newest(event, name) {
  const asked = fetch(event.request)
  // Kept even when it comes too late to be shown.
  event.waitUntil(
    asked.then(
      (r) => r.ok && keep(name, event.request, r.clone()),
      () => {},
    ),
  )
  const kept = await (await caches.open(name)).match(event.request)
  if (!kept) return (await asked).clone()
  try {
    const response = await soon(asked)
    return response.ok ? response.clone() : kept
  } catch {
    return kept
  }
}

async function keep(name, request, response) {
  try {
    await (await caches.open(name)).put(request, response)
  } catch {
    // Storage is full: it still works while there's a connection.
  }
}

async function soon(promise) {
  promise.catch(() => {}) // It may fail while the next line waits.
  const patience = (await caches.has(COMPUTER)) ? PATIENCE_AT_HOME : PATIENCE
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Too slow')), patience)),
  ])
}
