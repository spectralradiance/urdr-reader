import { useEffect, useSyncExternalStore } from 'react'
import { putSavedMusic, savedMusic } from './collection.ts'
import type { SavedMusic, Track } from './types.ts'

/** The user's playlists and favourites, which the desktop app keeps in one file. */

interface State {
  /** Null until read; nothing is written before then, or it would replace what's there. */
  saved: SavedMusic | null
  error: string | null
}

let state: State = { saved: null, error: null }
let reading: Promise<void> | undefined
let writing: Promise<unknown> = Promise.resolve()
const listeners = new Set<() => void>()
const set = (next: State) => {
  state = next
  for (const f of listeners) f()
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

function read() {
  reading ??= savedMusic().then(
    (saved) => set({ saved, error: null }),
    (e: unknown) => set({ saved: null, error: message(e) }),
  )
}

function change(next: (saved: SavedMusic) => SavedMusic) {
  if (!state.saved) return
  const saved = next(state.saved)
  set({ saved, error: null })
  // One at a time, so an older list never lands on top of a newer one.
  writing = writing
    .then(() => putSavedMusic(saved))
    .catch((e: unknown) => set({ ...state, error: `Not saved: ${message(e)}` }))
}

export function useSaved(): State {
  useEffect(read, [])
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => void listeners.delete(f)
    },
    () => state,
  )
}

export const toggleFavorite = ({ path }: Track) =>
  change((s) => ({
    ...s,
    favorites: s.favorites.includes(path)
      ? s.favorites.filter((p) => p !== path)
      : [...s.favorites, path],
  }))

const editPlaylist = (id: string, edit: (tracks: string[]) => string[]) =>
  change((s) => ({
    ...s,
    playlists: s.playlists.map((p) => (p.id === id ? { ...p, tracks: edit(p.tracks) } : p)),
  }))

/** Songs already in the list aren't added again. */
export const addToPlaylist = (id: string, tracks: Track[]) =>
  editPlaylist(id, (has) => [...new Set([...has, ...tracks.map((t) => t.path)])])

export const removeFromPlaylist = (id: string, { path }: Track) =>
  editPlaylist(id, (has) => has.filter((p) => p !== path))

export const newPlaylist = (name: string, tracks: Track[]) =>
  change((s) => ({
    ...s,
    playlists: [
      ...s.playlists,
      { id: crypto.randomUUID(), name, tracks: [...new Set(tracks.map((t) => t.path))] },
    ],
  }))

export const renamePlaylist = (id: string, name: string) =>
  change((s) => ({ ...s, playlists: s.playlists.map((p) => (p.id === id ? { ...p, name } : p)) }))

export const deletePlaylist = (id: string) =>
  change((s) => ({ ...s, playlists: s.playlists.filter((p) => p.id !== id) }))
