import { useSyncExternalStore } from 'react'
import { fromComputer } from '../../fylgja/storage/computer.ts'
import { coverUrl, trackUrl } from './collection.ts'
import type { Track } from './types.ts'

/**
 * Songs kept on a phone or tablet, to play away from the computer they're on. They're held as the
 * answers to their own addresses, which the service worker (pwa/sw.js) gives when they're asked
 * for, so nothing that shows a song needs to know where it comes from. Only songs that are here are
 * played (player.ts): none is streamed, so a poor connection can't interrupt one.
 */
const SONGS = 'urdr-songs'

let device: boolean | undefined
/** On the computer itself every song is there already. */
export const canDownload = () => (device ??= fromComputer() && 'caches' in globalThis)

/** On this device, on its way, or only on the computer. */
export type Where = 'here' | 'coming' | 'away'

interface State {
  /** The paths of songs kept here; null until looked up. */
  kept: ReadonlySet<string> | null
  /** The paths of songs asked for. */
  coming: ReadonlySet<string>
  /** Songs still to fetch, and all that were asked for since it was last idle. */
  left: number
  total: number
  error: string | null
}

let state: State = { kept: null, coming: new Set(), left: 0, total: 0, error: null }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  for (const f of listeners) f()
}

const pathOf = (url: string) =>
  decodeURIComponent(new URL(url).pathname).replace(/^\/music\/file\//, '')

let looked: Promise<void> | undefined
function look() {
  looked ??= (async () => {
    const urls = (await (await caches.open(SONGS)).keys()).map((r) => r.url)
    set({
      kept: new Set(urls.filter((u) => new URL(u).pathname.startsWith('/music/file/')).map(pathOf)),
    })
  })().catch((e: unknown) => {
    console.warn('The downloaded songs can’t be looked up', e)
    set({ kept: new Set() })
  })
  return looked
}

export const subscribe = (f: () => void) => {
  listeners.add(f)
  if (canDownload()) void look()
  return () => void listeners.delete(f)
}
export const useDownloads = (): State => useSyncExternalStore(subscribe, () => state)

let queue: Track[] = []
let running = false
/** Stops the song that's on its way. */
let fetching = new AbortController()

const waitFor = (songs: Track[], patch: Partial<State> = {}) => {
  queue = songs
  set({ coming: new Set(songs.map((t) => t.path)), left: songs.length, ...patch })
}

/** On the computer, every song is here. */
export function whereIs(track: Track): Where {
  if (!canDownload() || state.kept?.has(track.path)) return 'here'
  return state.coming.has(track.path) ? 'coming' : 'away'
}

/** Where an album or a playlist is, as a whole. */
function whereAre(tracks: readonly Track[]): Where {
  const all = tracks.map(whereIs)
  return all.includes('coming') ? 'coming' : all.includes('away') ? 'away' : 'here'
}
export const useWhere = (tracks: readonly Track[]) =>
  useSyncExternalStore(subscribe, () => whereAre(tracks))

/** Fetches these songs one after another: after any already waiting, or `soon`, before them. */
export async function download(tracks: readonly Track[], soon = false) {
  await look()
  const wanted = tracks.filter((t) => whereIs(t) === 'away')
  if (!wanted.length) return
  // The first is on its way already.
  const before = soon ? queue.slice(0, 1) : queue
  waitFor([...before, ...wanted, ...queue.slice(before.length)], {
    total: state.total + wanted.length,
    error: null,
  })
  if (!running) await run()
}

/** A song the computer doesn't have any more, which is no reason to stop fetching the others. */
class Gone extends Error {}

async function run() {
  running = true
  // Ask the browser not to clear them when space is short.
  void navigator.storage?.persist?.()
  // A tablet that turns its screen off soon stops fetching.
  const awake = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    const cache = await caches.open(SONGS)
    while (queue.length) {
      const [track] = queue
      fetching = new AbortController()
      const { signal } = fetching
      try {
        await keep(cache, trackUrl(track), signal)
        // Small beside the song, and asked for by any of them.
        await keep(cache, coverUrl(track)).catch(() => {})
        set({ kept: new Set(state.kept).add(track.path) })
      } catch (e) {
        // Taken out of the line, or even put back in it since.
        if (signal.aborted) continue
        if (!(e instanceof Gone)) throw e
        set({ error: `“${track.title}” isn’t on your computer any more.` })
      }
      waitFor(queue.filter((t) => t !== track))
    }
  } catch (e) {
    waitFor([], {
      error:
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? 'This device is out of room for more songs. You can clear some in Settings.'
          : e instanceof TypeError
            ? 'Your computer can’t be reached, so the download stopped. What arrived is kept.'
            : `The download stopped: ${e instanceof Error ? e.message : String(e)}`,
    })
  } finally {
    running = false
    waitFor([], { total: 0 })
    void awake?.release()
  }
}

async function keep(cache: Cache, url: string, signal?: AbortSignal) {
  const response = await fetch(url, { headers: { 'x-urdr': '1' }, signal })
  // An album without a picture answers with nothing, and that's worth keeping no more than an error.
  if (response.status !== 200) {
    if (response.ok) return
    const why = await response.text()
    throw response.status === 404 ? new Gone(why) : new Error(why)
  }
  await cache.put(url, response)
}

/** Stops fetching these songs, or all of them. Those that arrived stay. */
export function cancelDownloads(tracks?: readonly Track[]) {
  const gone = new Set(tracks?.map((t) => t.path) ?? state.coming)
  const [now] = queue
  const rest = queue.filter((t) => !gone.has(t.path))
  waitFor(rest, { total: rest.length ? state.total - (queue.length - rest.length) : 0 })
  if (now && gone.has(now.path)) fetching.abort()
}

/** Takes songs off this device. They stay on the computer. */
export async function removeDownloads(tracks: readonly Track[]) {
  const cache = await caches.open(SONGS)
  const kept = new Set(state.kept)
  for (const t of tracks) {
    await cache.delete(trackUrl(t))
    await cache.delete(coverUrl(t))
    kept.delete(t.path)
  }
  set({ kept })
}

export const megabytes = (tracks: readonly Track[]) => {
  const mb = tracks.reduce((n, t) => n + t.size, 0) / 1e6
  return mb < 1000 ? `${Math.max(1, Math.round(mb))} MB` : `${(mb / 1000).toFixed(1)} GB`
}
