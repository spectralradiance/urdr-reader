import { useSyncExternalStore } from 'react'
import { fromComputer } from '../../fylgja/storage/computer.ts'
import { coverUrl, trackUrl } from './collection.ts'
import type { Track } from './types.ts'

/**
 * Songs kept on a phone or tablet, to play away from the computer they're on. They're held as the
 * answers to their own addresses, which the service worker (pwa/sw.js) gives when they're asked
 * for, so nothing that plays or shows a song needs to know where it comes from.
 */
const SONGS = 'urdr-songs'

/** On the computer itself every song is there already. */
export const canDownload = () => fromComputer() && 'caches' in globalThis

interface State {
  /** The paths of songs kept here; null until looked up. */
  kept: ReadonlySet<string> | null
  /** Songs still to fetch, and all that were asked for since it was last idle. */
  left: number
  total: number
  error: string | null
}

let state: State = { kept: null, left: 0, total: 0, error: null }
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

export function useDownloads(): State {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      if (canDownload()) void look()
      return () => void listeners.delete(f)
    },
    () => state,
  )
}

let queue: Track[] = []
let running = false

/** Fetches these songs one after another, after any already waiting. */
export async function download(tracks: readonly Track[]) {
  await look()
  const waiting = new Set(queue.map((t) => t.path))
  const wanted = tracks.filter((t) => !state.kept?.has(t.path) && !waiting.has(t.path))
  if (!wanted.length) return
  queue.push(...wanted)
  set({ left: queue.length, total: state.total + wanted.length, error: null })
  if (!running) await run()
}

async function run() {
  running = true
  // Ask the browser not to clear them when space is short.
  void navigator.storage?.persist?.()
  // A tablet that turns its screen off soon stops fetching.
  const awake = await navigator.wakeLock?.request('screen').catch(() => null)
  const cache = await caches.open(SONGS)
  try {
    while (queue.length) {
      const [track] = queue
      await keep(cache, trackUrl(track))
      // Small beside the song, and asked for by any of them.
      await keep(cache, coverUrl(track)).catch(() => {})
      // Cancelled meanwhile, it's still here in full.
      queue = queue.filter((t) => t !== track)
      set({ kept: new Set(state.kept).add(track.path), left: queue.length })
    }
  } catch (e) {
    queue = []
    set({
      error:
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? 'This device is out of room for more songs.'
          : e instanceof TypeError
            ? 'Your computer can’t be reached, so the download stopped. What arrived is kept.'
            : `The download stopped: ${e instanceof Error ? e.message : String(e)}`,
    })
  } finally {
    running = false
    set({ left: 0, total: 0 })
    void awake?.release()
  }
}

async function keep(cache: Cache, url: string) {
  const response = await fetch(url, { headers: { 'x-urdr': '1' } })
  // An album without a picture answers with nothing, and that's worth keeping no more than an error.
  if (response.status !== 200) {
    if (response.ok) return
    throw new Error(await response.text())
  }
  await cache.put(url, response)
}

export function cancelDownloads() {
  queue = []
  set({ left: 0, total: 0 })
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
