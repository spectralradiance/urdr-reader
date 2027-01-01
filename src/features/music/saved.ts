import { useEffect, useSyncExternalStore } from 'react'
import { putSavedMusic, savedMusic } from './collection.ts'
import type { SavedMusic, Track } from './types.ts'

/**
 * The user's playlists and favourites, which the desktop app keeps in one file. Their other devices
 * change the same one, so it's read again just before each change, and when the page comes back.
 */

interface State {
  /** Null until read; nothing is written before then, or it would replace what's there. */
  saved: SavedMusic | null
  error: string | null
}

let state: State = { saved: null, error: null }
let reading: Promise<void> | undefined
let writing: Promise<unknown> = Promise.resolve()
/** Changes shown and not yet written. */
let waiting = 0
const listeners = new Set<() => void>()
const set = (next: State) => {
  state = next
  for (const f of listeners) f()
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

function read() {
  reading ??= savedMusic()
    .then(
      (saved) => set({ saved, error: null }),
      (e: unknown) => set({ saved: null, error: message(e) }),
    )
    .then(() =>
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void again()
      }),
    )
}

/** After any changes still being written, so they aren't undone on the page. */
const again = () =>
  (writing = writing
    .then(savedMusic)
    .then((saved) => set({ saved, error: null }))
    .catch((e: unknown) => console.warn('The playlists couldn’t be read again', e)))

/** `next` is run twice: on what's shown, and then on what the file holds by now. */
function change(next: (saved: SavedMusic) => SavedMusic) {
  const before = state.saved
  if (!before) return
  set({ saved: next(before), error: null })
  // One at a time, so an older list never lands on top of a newer one.
  writing = writing
    .then(async () => {
      const saved = next(await savedMusic())
      await putSavedMusic(saved)
      waiting--
      if (!waiting) set({ saved, error: null })
    })
    .catch((e: unknown) => {
      waiting--
      // Shown as it is in the file again, rather than as if it had been kept.
      set({ saved: waiting ? state.saved : before, error: `Not saved: ${message(e)}` })
    })
  waiting++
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

export function toggleFavorite({ path }: Track) {
  // What the user sees is what they're changing, whatever another device did since.
  const on = !state.saved?.favorites.includes(path)
  change((s) => ({
    ...s,
    favorites: [...s.favorites.filter((p) => p !== path), ...(on ? [path] : [])],
  }))
}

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

export function newPlaylist(name: string, tracks: Track[]) {
  const made = {
    id: crypto.randomUUID(),
    name,
    tracks: [...new Set(tracks.map((t) => t.path))],
  }
  change((s) => ({ ...s, playlists: [...s.playlists, made] }))
}

export const renamePlaylist = (id: string, name: string) =>
  change((s) => ({ ...s, playlists: s.playlists.map((p) => (p.id === id ? { ...p, name } : p)) }))

export const deletePlaylist = (id: string) =>
  change((s) => ({ ...s, playlists: s.playlists.filter((p) => p.id !== id) }))
