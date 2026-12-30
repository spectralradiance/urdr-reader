import { useSyncExternalStore } from 'react'

/** Genres the user doesn't want to see in their music. Their songs stay, and still play. */

const STORED = 'urdr.hidden-genres'

function read(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORED) ?? '[]')
    return Array.isArray(stored) ? stored.filter((s) => typeof s === 'string') : []
  } catch {
    return []
  }
}

let hidden: readonly string[] | undefined
const listeners = new Set<() => void>()
const get = () => (hidden ??= read())

export function hideGenre(name: string, hide: boolean) {
  const others = get().filter((g) => g !== name)
  hidden = hide ? [...others, name] : others
  localStorage.setItem(STORED, JSON.stringify(hidden))
  for (const f of listeners) f()
}

export const useHiddenGenres = () =>
  useSyncExternalStore((f) => {
    listeners.add(f)
    return () => void listeners.delete(f)
  }, get)
