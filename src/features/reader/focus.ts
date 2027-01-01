import { useSyncExternalStore } from 'react'

/**
 * A text opens on an ordinary page, between the app's header and footer. Focus opens the reader
 * view instead, which has the whole screen to itself (ui/fullScreen.ts). It's one text's at a time, and ends on leaving it.
 */
let focused: string | null = null
const listeners = new Set<() => void>()

function set(id: string | null) {
  if (id === focused) return
  focused = id
  for (const f of listeners) f()
}

export const focus = {
  toggle: (id: string) => set(focused === id ? null : id),
  leave: () => set(null),
}

/** The ID of the text in the reader view. */
export const useFocused = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => void listeners.delete(f)
    },
    () => focused,
  )

/** Poems are only ever read on the page. Kinds are the user's own words: "Poem", "Prose poem". */
export const isPoem = (kind: string | undefined) => /\bpoems?\b/i.test(kind ?? '')

export const SHELL_TOP = 'shell-top'
/** How much of the window the app's header covers, with what's playing; none in the reader view. */
export const shellTop = () => document.getElementById(SHELL_TOP)?.offsetHeight ?? 0
