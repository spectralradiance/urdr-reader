import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useSyncExternalStore } from 'react'
import { db, type Article, type Source } from '../db/db.ts'
import { refreshAll, refreshState, STALE_MS } from './engine.ts'

export function useSources(): Source[] | undefined {
  return useLiveQuery(() => db.sources.orderBy('addedAt').toArray(), [])
}

/** Newest first, from one source or all of them. */
export function useArticles(sourceId?: string, limit = 300): Article[] | undefined {
  return useLiveQuery(
    () =>
      sourceId
        ? db.articles
            .where('[sourceId+publishedAt]')
            .between([sourceId, -Infinity], [sourceId, Infinity])
            // oxlint-disable-next-line unicorn/no-array-reverse -- Dexie's Collection.reverse() sets the query order; it isn't Array#reverse
            .reverse()
            .limit(limit)
            .toArray()
        : // oxlint-disable-next-line unicorn/no-array-reverse -- Dexie's Collection.reverse()
          db.articles.orderBy('publishedAt').reverse().limit(limit).toArray(),
    [sourceId, limit],
  )
}

export function useArticle(id: string | undefined) {
  return useLiveQuery(async () => {
    const article = id ? await db.articles.get(id) : undefined
    const source = article ? await db.sources.get(article.sourceId) : undefined
    return { article, source }
  }, [id])
}

/** Unread counts per source id. */
export function useUnreadCounts(): Map<string, number> | undefined {
  return useLiveQuery(async () => {
    const counts = new Map<string, number>()
    await db.articles.each((a) => {
      if (!a.readAt) counts.set(a.sourceId, (counts.get(a.sourceId) ?? 0) + 1)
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
