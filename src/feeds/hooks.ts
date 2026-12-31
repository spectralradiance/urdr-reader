import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useSyncExternalStore } from 'react'
import { db, type Article, type ContentFilter, type Source } from '../db/db.ts'
import { refreshAll, refreshState, STALE_MS } from './engine.ts'
import { articleFilter } from './filters.ts'

export function useSources(): Source[] | undefined {
  return useLiveQuery(() => db.sources.orderBy('addedAt').toArray(), [])
}

export type ArticleView = {
  sourceId?: string
  tag?: string
  /** Only episodes to hear, or only what's to be read. */
  kind?: 'hear' | 'read'
  /** Words in its title or summary. */
  find?: string
}

/**
 * Newest first, from one source, one tag's sources, or all of them, with filter rules
 * applied. `hidden` counts what the rules took out of this view.
 */
export function useArticles(view: ArticleView, limit = 300) {
  const { sourceId, tag, kind, find = '' } = view
  return useLiveQuery(async () => {
    const [sources, filters] = await Promise.all([db.sources.toArray(), db.filters.toArray()])
    const byId = new Map(sources.map((s) => [s.id, s]))
    const passes = articleFilter(filters, byId)
    const inView = tag
      ? new Set(sources.filter((s) => s.tags.includes(tag)).map((s) => s.id))
      : undefined
    const wanted = find.toLocaleLowerCase().split(/\s+/).filter(Boolean)
    let hidden = 0
    const keep = (a: Article) => {
      if (inView && !inView.has(a.sourceId)) return false
      if (kind && (kind === 'hear') !== Boolean(a.audio)) return false
      if (wanted.length) {
        const text = `${a.title} ${a.author} ${a.summary}`.toLocaleLowerCase()
        if (!wanted.every((w) => text.includes(w))) return false
      }
      if (passes(a)) return true
      hidden++
      return false
    }
    const articles = sourceId
      ? await db.articles
          .where('[sourceId+publishedAt]')
          .between([sourceId, -Infinity], [sourceId, Infinity])
          // oxlint-disable-next-line unicorn/no-array-reverse -- Dexie's Collection.reverse() sets the query order; it isn't Array#reverse
          .reverse()
          .filter(keep)
          .limit(limit)
          .toArray()
      : // oxlint-disable-next-line unicorn/no-array-reverse -- Dexie's Collection.reverse()
        await db.articles.orderBy('publishedAt').reverse().filter(keep).limit(limit).toArray()
    return { articles, hidden }
  }, [sourceId, tag, kind, find, limit])
}

/** Every tag in use, alphabetically. */
export function useTags(): string[] | undefined {
  return useLiveQuery(async () => {
    const tags = (await db.sources.orderBy('tags').uniqueKeys()) as string[]
    return tags.toSorted((a, b) => a.localeCompare(b))
  }, [])
}

export function useFilters(): ContentFilter[] | undefined {
  return useLiveQuery(() => db.filters.orderBy('createdAt').toArray(), [])
}

export function useArticle(id: string | undefined) {
  return useLiveQuery(async () => {
    const article = id ? await db.articles.get(id) : undefined
    const source = article ? await db.sources.get(article.sourceId) : undefined
    return { article, source }
  }, [id])
}

/** Unread counts per source id, not counting articles the filter rules hide. */
export function useUnreadCounts(): Map<string, number> | undefined {
  return useLiveQuery(async () => {
    const [sources, filters] = await Promise.all([db.sources.toArray(), db.filters.toArray()])
    const passes = articleFilter(filters, new Map(sources.map((s) => [s.id, s])))
    const counts = new Map<string, number>()
    await db.articles.each((a) => {
      if (!a.readAt && passes(a)) counts.set(a.sourceId, (counts.get(a.sourceId) ?? 0) + 1)
    })
    return counts
  }, [])
}

/** Refreshes stale sources on mount and every few minutes while mounted. */
export function useAutoRefresh() {
  const refreshing = useSyncExternalStore(refreshState.subscribe, refreshState.get)
  useEffect(() => {
    void refreshAll()
    const timer = setInterval(() => void refreshAll(), STALE_MS)
    return () => clearInterval(timer)
  }, [])
  return { refreshing, refreshNow: () => refreshAll({ force: true }) }
}
