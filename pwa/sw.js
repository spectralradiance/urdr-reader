// Lets the site open without a connection, which also makes it installable. The build fills in
// the app's own files (pwa/plugin.ts). The library and the user's books aren't here: they're in the
// browser's file storage and IndexedDB, which this never touches.

/* global __VERSION__, __FILES__ */
const PREFIX = 'urdr-app-'
const APP = PREFIX + __VERSION__
/** Project Gutenberg books that have been opened. */
const BOOKS = 'urdr-books'
/** How long a page waits for a poor connection before the copy on the device is used. */
const PATIENCE = 4000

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
  if (url.pathname.startsWith('/proxy/')) return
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

async function book(event) {
  const asked = fetch(event.request)
  // Kept even when it comes too late to be shown.
  event.waitUntil(
    asked.then(
      (r) => r.ok && keep(BOOKS, event.request, r.clone()),
      () => {},
    ),
  )
  const kept = await (await caches.open(BOOKS)).match(event.request)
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

const soon = (promise) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Too slow')), PATIENCE)),
  ])
