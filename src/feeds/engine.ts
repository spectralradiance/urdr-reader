// The feed engine. Runs entirely on the device: sources and articles live in Dexie, and
// feeds are fetched from here. Only the network hop differs by platform (fetchFeedXml).

import { db, type Article, type Source } from '../db/db.ts'
import { normalizeTags } from './filters.ts'
import { buildOpml, type OpmlEntry } from './opml.ts'
import { parseFeed, type ParsedFeed } from './parse.ts'
import { hashId, httpUrl } from './text.ts'

/** Articles kept per source; older ones are dropped on refresh. */
const KEEP_PER_SOURCE = 200
const KEEP_EPISODES = 2000
/** A source isn't refetched more often than this unless the reader asks. */
export const STALE_MS = 15 * 60_000

type Fetched =
  | { status: 'not-modified' }
  | { status: 'ok'; feedUrl: string; xml: string; etag?: string; lastModified?: string }

/**
 * The one platform-specific step. The web build goes through the relay (/proxy/feed),
 * because browsers can't read most feeds cross-origin. Desktop and mobile shells will fetch
 * directly here, with the same discovery rules.
 */
async function fetchFeedXml(
  url: string,
  opts: { discover?: boolean; etag?: string; lastModified?: string } = {},
): Promise<Fetched> {
  const params = new URLSearchParams({ url })
  if (opts.discover) params.set('discover', '1')
  const headers: Record<string, string> = {}
  if (opts.etag) headers['x-etag'] = opts.etag
  if (opts.lastModified) headers['x-last-modified'] = opts.lastModified
  const res = await fetch(`/proxy/feed?${params}`, { headers })
  if (res.status === 304) return { status: 'not-modified' }
  if (!res.ok) throw new Error((await res.text()) || `Feed failed (${res.status})`)
  return {
    status: 'ok',
    feedUrl: res.headers.get('x-feed-url') ?? url,
    xml: await res.text(),
    etag: res.headers.get('x-etag') ?? undefined,
    lastModified: res.headers.get('x-last-modified') ?? undefined,
  }
}

/**
 * What the reader typed → an address to discover a feed from. A bare word is taken as a
 * Substack name ("astralcodexten"); anything else as a site or feed address.
 */
export function normalizeInput(input: string): string | null {
  const s = input.trim()
  if (!s) return null
  if (/^[a-z0-9-]+$/i.test(s)) return `https://${s.toLowerCase()}.substack.com/feed`
  return httpUrl(/^https?:\/\//i.test(s) ? s : `https://${s}`)
}

const parse = (xml: string, feedUrl: string): ParsedFeed => parseFeed(xml, new DOMParser(), feedUrl)

/** Find the feed behind what the reader typed, save it, and store its articles. */
export async function addSource(input: string): Promise<Source> {
  const start = normalizeInput(input)
  if (!start) throw new Error('Type a site, feed address or Substack name')
  const fetched = await fetchFeedXml(start, { discover: true })
  if (fetched.status !== 'ok') throw new Error('Could not read that feed')

  const existing = await db.sources.where('feedUrl').equals(fetched.feedUrl).first()
  if (existing) return existing

  const feed = parse(fetched.xml, fetched.feedUrl)
  const source: Source = {
    id: hashId(fetched.feedUrl),
    feedUrl: fetched.feedUrl,
    siteUrl: feed.siteUrl ?? undefined,
    title: feed.title ?? new URL(fetched.feedUrl).hostname,
    description: feed.description ?? undefined,
    icon: feed.icon ?? undefined,
    tags: [],
    addedAt: Date.now(),
    lastFetchedAt: Date.now(),
    etag: fetched.etag,
    lastModified: fetched.lastModified,
    podcast: isPodcast(feed),
  }
  await db.transaction('rw', db.sources, db.articles, async () => {
    await db.sources.put(source)
    await storeArticles(source, feed)
  })
  return source
}

export async function removeSource(id: string): Promise<void> {
  await db.transaction('rw', db.sources, db.articles, db.filters, async () => {
    await db.articles.where('sourceId').equals(id).delete()
    await db.sources.delete(id)
    await db.filters.filter((f) => f.scope.kind === 'source' && f.scope.sourceId === id).delete()
  })
}

/** Fetch one source. Errors are recorded on the source rather than thrown. */
export async function refreshSource(source: Source): Promise<void> {
  try {
    const fetched = await fetchFeedXml(source.feedUrl, {
      etag: source.etag,
      lastModified: source.lastModified,
    })
    if (fetched.status === 'not-modified') {
      await db.sources.update(source.id, { lastFetchedAt: Date.now(), lastError: undefined })
      return
    }
    const feed = parse(fetched.xml, fetched.feedUrl)
    await db.transaction('rw', db.sources, db.articles, async () => {
      await db.sources.update(source.id, {
        lastFetchedAt: Date.now(),
        lastError: undefined,
        etag: fetched.etag,
        lastModified: fetched.lastModified,
        // Upgraded follows have no icon or description until their first fetch.
        icon: source.icon ?? feed.icon ?? undefined,
        description: source.description ?? feed.description ?? undefined,
        siteUrl: source.siteUrl ?? feed.siteUrl ?? undefined,
        podcast: isPodcast(feed),
      })
      await storeArticles(source, feed)
    })
  } catch (err) {
    await db.sources.update(source.id, {
      lastFetchedAt: Date.now(),
      lastError: (err as Error).message,
    })
  }
}

// Whether a refresh is running, for spinners. A tiny store so every view agrees.
let refreshing = 0
const listeners = new Set<() => void>()
const setRefreshing = (delta: number) => {
  refreshing += delta
  for (const l of listeners) l()
}
export const refreshState = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  get: () => refreshing > 0,
}

/** Refresh every source that's stale (or all of them with `force`), a few at a time. */
export async function refreshAll({ force = false } = {}): Promise<void> {
  setRefreshing(1)
  try {
    await refreshDue(force)
  } finally {
    setRefreshing(-1)
  }
}

async function refreshDue(force: boolean): Promise<void> {
  const now = Date.now()
  const due = (await db.sources.toArray()).filter(
    (s) => force || !s.lastFetchedAt || now - s.lastFetchedAt > STALE_MS,
  )
  const queue = [...due]
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) await refreshSource(s)
  }
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker))
}

/** Episodes this much older than the following of their show are still new to the user. */
const FRESH_MS = 14 * 24 * 60 * 60_000

const isPodcast = (feed: ParsedFeed) =>
  feed.items.filter((i) => i.audio).length > feed.items.length / 2

/** Upsert a feed's articles, keeping read state, then trim the oldest. */
async function storeArticles(source: Source, feed: ParsedFeed): Promise<void> {
  const sourceId = source.id
  const now = Date.now()
  const podcast = isPodcast(feed)
  const rows: Article[] = feed.items.map((item) => ({
    id: hashId(`${sourceId} ${item.guid}`),
    sourceId,
    guid: item.guid,
    url: item.url ?? undefined,
    title: item.title ?? undefined,
    author: item.author ?? undefined,
    summary: item.summary ?? undefined,
    contentHtml: item.contentHtml ?? undefined,
    fullText: item.fullText,
    image: item.image ?? undefined,
    ...(item.audio && { audio: item.audio }),
    ...(item.transcripts.length && { transcripts: item.transcripts }),
    categories: item.categories,
    publishedAt: item.publishedAt,
    fetchedAt: now,
  }))
  const existing = await db.articles.bulkGet(rows.map((r) => r.id))
  rows.forEach((row, i) => {
    const old = existing[i]
    if (!old) {
      // A show's years of back episodes aren't news: only what comes from now on is.
      if (podcast && row.publishedAt < source.addedAt - FRESH_MS) row.readAt = source.addedAt
      return
    }
    row.readAt = old.readAt
    // Keep the first-seen date when a feed has no dates and we filled in "now".
    row.publishedAt = Math.min(row.publishedAt, old.publishedAt)
  })
  await db.articles.bulkPut(rows)

  const extra = await db.articles
    .where('[sourceId+publishedAt]')
    .between([sourceId, -Infinity], [sourceId, Infinity])
    // oxlint-disable-next-line unicorn/no-array-reverse -- Dexie's Collection.reverse() sets the query order; it isn't Array#reverse
    .reverse()
    .offset(podcast ? KEEP_EPISODES : KEEP_PER_SOURCE)
    .primaryKeys()
  if (extra.length) await db.articles.bulkDelete(extra)
}

export async function markRead(id: string, read = true): Promise<void> {
  await db.articles.update(id, { readAt: read ? Date.now() : undefined })
}

/** Replace a source's tags. */
export async function setSourceTags(id: string, tags: string[]): Promise<void> {
  await db.sources.update(id, { tags: normalizeTags(tags) })
}

/** A feed to follow from a list (an OPML file, a Substack profile). */
export type ImportEntry = OpmlEntry & { icon?: string }

/**
 * Follow a list of feeds without fetching them; the next refresh does. Sources that
 * already exist keep their title and gain the entry's tags. Returns how many were new.
 */
export async function importSources(entries: ImportEntry[]): Promise<number> {
  let added = 0
  await db.transaction('rw', db.sources, async () => {
    for (const [i, e] of entries.entries()) {
      const existing = await db.sources.where('feedUrl').equals(e.xmlUrl).first()
      if (existing) {
        await db.sources.update(existing.id, { tags: normalizeTags([...existing.tags, ...e.tags]) })
        continue
      }
      await db.sources.add({
        id: hashId(e.xmlUrl),
        feedUrl: e.xmlUrl,
        siteUrl: e.htmlUrl ?? undefined,
        title: e.title ?? new URL(e.xmlUrl).hostname,
        icon: e.icon,
        tags: normalizeTags(e.tags),
        // Keeps the list's order in views sorted by addedAt.
        addedAt: Date.now() + i,
      })
      added++
    }
  })
  return added
}

export async function exportOpml(): Promise<string> {
  const sources = await db.sources.orderBy('addedAt').toArray()
  return buildOpml(
    'Urdr feeds',
    sources.map((s) => ({
      title: s.title,
      xmlUrl: s.feedUrl,
      htmlUrl: s.siteUrl ?? null,
      tags: s.tags,
    })),
  )
}
