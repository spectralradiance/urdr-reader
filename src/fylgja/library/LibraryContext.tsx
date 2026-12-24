import { createContext, use, useSyncExternalStore, type ReactNode } from 'react'
import type { Library } from './library.ts'

interface LibraryContextValue {
  library: Library
  /** False when the browser has no private file storage and the library lives in memory. */
  persistent: boolean
}

const LibraryContext = createContext<LibraryContextValue | null>(null)

export function LibraryProvider({
  children,
  ...value
}: LibraryContextValue & { children: ReactNode }) {
  return <LibraryContext value={value}>{children}</LibraryContext>
}

export function useLibraryContext(): LibraryContextValue {
  const value = use(LibraryContext)
  if (!value) throw new Error('useLibraryContext needs a LibraryProvider')
  return value
}

export const useLibrary = () => useLibraryContext().library

/** All saved items, newest first; re-renders when the library changes. */
export function useItems() {
  const library = useLibrary()
  return useSyncExternalStore(library.subscribe, library.items)
}

/** A number that changes whenever the library does; use it as a memo dependency. */
export function useLibraryVersion() {
  const library = useLibrary()
  return useSyncExternalStore(library.subscribe, library.version)
}

/** The user's own fields; re-renders when the library changes. */
export function useFields() {
  const library = useLibrary()
  return useSyncExternalStore(library.subscribe, library.fields)
}

/** Tags in use, with counts; re-renders when the library changes. */
export function useTags() {
  const library = useLibrary()
  return useSyncExternalStore(library.subscribe, library.tags)
}
