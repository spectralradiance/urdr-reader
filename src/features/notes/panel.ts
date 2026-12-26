import { useEffect, useState, useSyncExternalStore } from 'react'

/** The notes beside the page: whether they're open, how wide, and text on its way into them. */
export interface PanelState {
  open: boolean
  width: number
  /** A passage the user sent to their notes, until the panel has put it in. */
  incoming: string | null
}

const KEY = 'urdr.notesPanel'
const MIN = 260
const MAX = 720
/** On a narrower window the notes lie over the page instead of beside it. */
const ROOM_FOR_PAGE = 420

const clamp = (width: number) => Math.round(Math.min(MAX, Math.max(MIN, width)))

let state: PanelState = load()
const listeners = new Set<() => void>()

function load(): PanelState {
  try {
    const { open, width } = JSON.parse(localStorage.getItem(KEY) ?? '') as PanelState
    return { open: open === true, width: clamp(width || 380), incoming: null }
  } catch {
    return { open: false, width: 380, incoming: null }
  }
}

function set(patch: Partial<PanelState>) {
  state = { ...state, ...patch }
  localStorage.setItem(KEY, JSON.stringify({ open: state.open, width: state.width }))
  for (const f of listeners) f()
}

export const notesPanel = {
  toggle: () => set({ open: !state.open }),
  close: () => set({ open: false }),
  resize: (width: number) => set({ width: clamp(width) }),
  send: (text: string) => set({ open: true, incoming: text }),
  received: () => set({ incoming: null }),
}

export const useNotesPanel = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => void listeners.delete(f)
    },
    () => state,
  )

/** How much of the window's width the notes take from the page. */
export function useNotesWidth(): number {
  const { open, width } = useNotesPanel()
  const [room, setRoom] = useState(window.innerWidth)
  useEffect(() => {
    const onResize = () => setRoom(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return open && room - width >= ROOM_FOR_PAGE ? width : 0
}

/** Adds a piece to notes, with a blank line between. */
export const joinNotes = (notes: string, piece: string) =>
  notes.trim() ? `${notes.trimEnd()}\n\n${piece}` : piece

/** A passage as it goes into notes: quoted, with its place, and room to write under it. */
export const passageNote = (text: string, place: string) =>
  `${text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')}\n> (${place})\n\n`
