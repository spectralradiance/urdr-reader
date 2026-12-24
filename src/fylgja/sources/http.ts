/**
 * How the adapters call public APIs: requests to one source are spaced out to respect its
 * rate limit, "busy" answers are retried, and successful answers are cached on the device
 * so repeat searches and lookups don't hit the source again (docs/PLAN.md, "Search layer").
 */

export interface CacheEntry {
  /** When the answer was fetched, in ms since the epoch. */
  at: number
  body: unknown
}

export interface JsonCache {
  get(key: string): Promise<CacheEntry | undefined>
  set(key: string, entry: CacheEntry): Promise<void>
}

export class MemoryJsonCache implements JsonCache {
  private readonly entries = new Map<string, CacheEntry>()
  async get(key: string) {
    return this.entries.get(key)
  }
  async set(key: string, entry: CacheEntry) {
    this.entries.set(key, entry)
  }
}

/** The browser's Cache Storage: survives restarts, private to this site and device. */
export class CacheStorageJsonCache implements JsonCache {
  private readonly name: string
  constructor(name = 'fylgja-api-v1') {
    this.name = name
  }
  // Cache Storage keys are requests, so each key becomes a URL on a made-up host.
  private request(key: string) {
    return new Request(`https://cache.invalid/${encodeURIComponent(key)}`)
  }
  async get(key: string) {
    const res = await (await caches.open(this.name)).match(this.request(key))
    return res ? ((await res.json()) as CacheEntry) : undefined
  }
  async set(key: string, entry: CacheEntry) {
    await (await caches.open(this.name)).put(this.request(key), Response.json(entry))
  }
}

/** The cache for this device: Cache Storage where the browser has it, else memory. */
export function defaultCache(): JsonCache {
  return typeof caches === 'undefined' ? new MemoryJsonCache() : new CacheStorageJsonCache()
}

export class HttpError extends Error {
  readonly status: number
  constructor(source: string, status: number) {
    super(`${source} answered ${status}`)
    this.status = status
  }
}

export interface FetcherOptions {
  /** Name used in error messages, such as "MusicBrainz". */
  source: string
  /** Shortest gap between the start of two requests to this source. */
  minIntervalMs: number
  cache: JsonCache
  /** How many times to retry a 429 or 503 answer. */
  retries?: number
  now?: () => number
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

export interface GetJsonOptions {
  /** How long a cached answer stays good. 0 skips the cache. */
  ttlMs: number
  /** The cache key, when the URL holds something that mustn't be stored, such as an API key. */
  cacheKey?: string
  headers?: Record<string, string>
  signal?: AbortSignal
}

export type GetJson = <T>(url: string, options: GetJsonOptions) => Promise<T>

function abortableSleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  })
}

export const HOUR = 60 * 60_000
export const DAY = 24 * HOUR

export function createFetcher(options: FetcherOptions): GetJson {
  const { source, minIntervalMs, cache, retries = 2 } = options
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? abortableSleep
  let nextSlot = 0

  /** Waits for this source's next free slot. Slots are handed out in call order. */
  async function slot(signal?: AbortSignal) {
    const start = Math.max(now(), nextSlot)
    nextSlot = start + minIntervalMs
    const wait = start - now()
    if (wait > 0) await sleep(wait, signal)
  }

  return async function getJson<T>(url: string, opts: GetJsonOptions): Promise<T> {
    const key = opts.cacheKey ?? url
    if (opts.ttlMs > 0) {
      const hit = await cache.get(key).catch(() => undefined)
      if (hit && now() - hit.at < opts.ttlMs) return hit.body as T
    }

    for (let attempt = 0; ; attempt++) {
      await slot(opts.signal)
      const res = await fetch(url, {
        signal: opts.signal,
        headers: { Accept: 'application/json', ...opts.headers },
      })
      if ((res.status === 429 || res.status === 503) && attempt < retries) {
        const after = Number(res.headers.get('Retry-After'))
        await sleep(after > 0 ? after * 1000 : 1500 * (attempt + 1), opts.signal)
        continue
      }
      if (!res.ok) throw new HttpError(source, res.status)
      const body = (await res.json()) as T
      // A full or blocked cache shouldn't fail the request.
      if (opts.ttlMs > 0) await cache.set(key, { at: now(), body }).catch(() => {})
      return body
    }
  }
}
