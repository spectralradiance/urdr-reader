import { useQueries } from '@tanstack/react-query'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Follow } from '../db/db.ts'
import { fetchSubstack } from './substack.ts'
import type { FeedItem } from './types.ts'

export function useFollows(): Follow[] | undefined {
  // The filter drops Bluesky follows a copied Echtra database may still carry.
  return useLiveQuery(
    () =>
      db.follows
        .orderBy('addedAt')
        .filter((f) => f.source === 'substack')
        .toArray(),
    [],
  )
}

/** Every followed feed, merged newest-first. Polls only while mounted. */
export function useMergedFeeds(follows: Follow[] | undefined) {
  const results = useQueries({
    queries: (follows ?? []).map((follow) => ({
      queryKey: ['feed', follow.id],
      queryFn: () => fetchSubstack(follow),
      staleTime: 5 * 60_000,
      refetchInterval: 10 * 60_000,
    })),
  })

  const seen = new Set<string>()
  const items: FeedItem[] = []
  for (const r of results)
    for (const item of r.data ?? []) {
      if (!seen.has(item.url)) {
        seen.add(item.url)
        items.push(item)
      }
    }
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return {
    items,
    loading: results.some((r) => r.isLoading),
    errors: results.flatMap((r, i) =>
      r.error && follows ? [{ follow: follows[i], message: r.error.message }] : [],
    ),
    refetch: () => results.forEach((r) => r.refetch()),
  }
}
