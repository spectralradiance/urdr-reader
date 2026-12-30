import { createContext, use, useSyncExternalStore, type ReactNode } from 'react'
import type { BookSync } from './bookSync.ts'
import type { SyncController } from './syncController.ts'

const SyncContext = createContext<SyncController | null>(null)
const BooksContext = createContext<BookSync | null>(null)

export function SyncProvider({
  controller,
  books,
  children,
}: {
  controller: SyncController
  books: BookSync
  children: ReactNode
}) {
  return (
    <SyncContext value={controller}>
      <BooksContext value={books}>{children}</BooksContext>
    </SyncContext>
  )
}

export function useSyncController(): SyncController {
  const c = use(SyncContext)
  if (!c) throw new Error('useSyncController needs a SyncProvider')
  return c
}

export function useBookSync(): BookSync {
  const b = use(BooksContext)
  if (!b) throw new Error('useBookSync needs a SyncProvider')
  return b
}

/** Where the books' files stand; re-renders on change. */
export function useBookSyncState() {
  const b = useBookSync()
  return useSyncExternalStore(b.subscribe, b.getSnapshot)
}

/** Sync status, the connected repository and conflicts to review; re-renders on change. */
export function useSyncState() {
  const c = useSyncController()
  return useSyncExternalStore(c.subscribe, c.getSnapshot)
}
