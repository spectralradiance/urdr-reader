import { createContext, use, useSyncExternalStore, type ReactNode } from 'react'
import type { SyncController } from './syncController.ts'

const SyncContext = createContext<SyncController | null>(null)

export function SyncProvider({
  controller,
  children,
}: {
  controller: SyncController
  children: ReactNode
}) {
  return <SyncContext value={controller}>{children}</SyncContext>
}

export function useSyncController(): SyncController {
  const c = use(SyncContext)
  if (!c) throw new Error('useSyncController needs a SyncProvider')
  return c
}

/** Sync status, the connected repository and conflicts to review; re-renders on change. */
export function useSyncState() {
  const c = useSyncController()
  return useSyncExternalStore(c.subscribe, c.getSnapshot)
}
