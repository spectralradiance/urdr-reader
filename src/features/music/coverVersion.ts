import { useSyncExternalStore } from 'react'

/** Goes up as covers are found, so that albums shown without one look again. */
let version = 0
const listeners = new Set<() => void>()

export function coversFound(found: number, looking: boolean) {
  // Not for every one: each time, all the albums on the page without a picture ask again.
  const next = looking ? Math.floor(found / 10) * 10 : found
  if (next === version) return
  version = next
  for (const f of listeners) f()
}

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
export const useCoverVersion = () => useSyncExternalStore(subscribe, () => version)
