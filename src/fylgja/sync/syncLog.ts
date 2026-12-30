/** What sync has been doing, newest first, for the user to follow in Settings. Kept on this device. */
export interface LogEntry {
  at: number
  text: string
  problem?: boolean
}

const KEY = 'urdr.sync.log'
const MOST = 200

function read(): LogEntry[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as LogEntry[]
  } catch {
    return []
  }
}

let entries = read()
const listeners = new Set<() => void>()

/** Adds a line. The same thing again only moves the time of the last one, so checks don't pile up. */
export function logSync(text: string, problem = false) {
  const rest = entries[0]?.text === text ? entries.slice(1) : entries
  entries = [{ at: Date.now(), text, ...(problem && { problem }) }, ...rest].slice(0, MOST)
  try {
    localStorage.setItem(KEY, JSON.stringify(entries))
  } catch {
    // Storage blocked or full: it's shown until the page closes.
  }
  for (const l of listeners) l()
}

export const syncLog = {
  getSnapshot: () => entries,
  subscribe(listener: () => void) {
    // Another tab may be the one syncing.
    const heard = (e: StorageEvent) => {
      if (e.key !== KEY) return
      entries = read()
      listener()
    }
    listeners.add(listener)
    window.addEventListener('storage', heard)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', heard)
    }
  },
}
