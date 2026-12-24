import { useSyncExternalStore } from 'react'

/**
 * The user's own TMDB key (docs/PLAN.md, "Storage and sync"). It stays in this browser's
 * storage, never in the library files: those go to a Git repo from Phase 4, and a key
 * doesn't belong in a repo. Each device asks for it once.
 */
const STORAGE_KEY = 'fylgja.tmdbKey'
const listeners = new Set<() => void>()
let memory: string | null = null

export function getTmdbKey(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? memory
  } catch {
    return memory
  }
}

export function setTmdbKey(key: string | null) {
  const value = key?.trim() || null
  memory = value
  try {
    if (value) localStorage.setItem(STORAGE_KEY, value)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage blocked: the key lasts for this tab only.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useTmdbKey = () => useSyncExternalStore(subscribe, getTmdbKey)
