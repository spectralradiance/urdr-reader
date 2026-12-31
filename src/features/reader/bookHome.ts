import { isSavedCopy } from '../../books/saved.ts'

/** Where each saved copy was opened from, to go back there. */
const openedFrom = new Map<string, string>()

export const leftFor = (id: string, from: string) => void openedFrom.set(id, from)

/** Where the reader's Back goes: the book's page, or the list a saved copy was opened from. */
export const bookHome = (id: string) =>
  isSavedCopy(id) ? (openedFrom.get(id) ?? '/topics') : `/book/${id}`
