import { isLocalBook, originalFile } from '../../books/local.ts'
import type { ReadingPosition, ShelfBook } from '../../db/db.ts'

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** Save the imported EPUB back to the device, as it was imported. */
export async function downloadOriginal(id: string, fileName: string) {
  const blob = await originalFile(id)
  if (!blob) return
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export type LibraryFilter = 'all' | 'reading' | 'unread' | 'finished' | 'imported' | 'free'
export type LibrarySort = 'recent' | 'added' | 'title' | 'author' | 'progress'

export const FILTERS: { id: LibraryFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'reading', label: 'Reading' },
  { id: 'unread', label: 'Not started' },
  { id: 'finished', label: 'Finished' },
  { id: 'imported', label: 'Your files' },
  { id: 'free', label: 'Free books' },
]

export const SORTS: { id: LibrarySort; label: string }[] = [
  { id: 'recent', label: 'Recently read' },
  { id: 'added', label: 'Recently added' },
  { id: 'title', label: 'Title' },
  { id: 'author', label: 'Author' },
  { id: 'progress', label: 'Progress' },
]

const FINISHED = 0.99
const ARTICLES = /^(the|a|an)\s+/i
const titleKey = (b: ShelfBook) => b.title.replace(ARTICLES, '').toLowerCase()

export const isFinished = (b: ShelfBook, p?: ReadingPosition) =>
  Boolean(b.finishedAt) || (p?.percent ?? 0) >= FINISHED

/** Filter, search and sort the shelf. Pure, so it's testable. */
export function arrangeShelf(
  shelf: ShelfBook[],
  /** Bookmarks: a book without one isn't being read, though it may have been opened. */
  progress: Map<string, ReadingPosition>,
  { filter, sort, query }: { filter: LibraryFilter; sort: LibrarySort; query: string },
): ShelfBook[] {
  const q = query.trim().toLowerCase()
  const matches = (b: ShelfBook) => {
    const p = progress.get(b.bookId)
    switch (filter) {
      case 'reading':
        return Boolean(p) && !isFinished(b, p)
      case 'unread':
        return !p && !b.finishedAt
      case 'finished':
        return isFinished(b, p)
      case 'imported':
        return isLocalBook(b.bookId)
      case 'free':
        return !isLocalBook(b.bookId)
      default:
        return true
    }
  }
  const found = shelf.filter(
    (b) =>
      matches(b) &&
      (!q ||
        b.title.toLowerCase().includes(q) ||
        b.authors.some((a) => a.toLowerCase().includes(q))),
  )
  const compare: Record<LibrarySort, (a: ShelfBook, b: ShelfBook) => number> = {
    // What's being read comes first, however many books have been added since.
    recent: (a, b) =>
      (progress.get(b.bookId)?.updatedAt ?? 0) - (progress.get(a.bookId)?.updatedAt ?? 0) ||
      b.addedAt - a.addedAt,
    added: (a, b) => b.addedAt - a.addedAt,
    title: (a, b) => titleKey(a).localeCompare(titleKey(b)),
    author: (a, b) =>
      Number(!a.authors.length) - Number(!b.authors.length) ||
      (a.authors[0] ?? '').localeCompare(b.authors[0] ?? '') ||
      titleKey(a).localeCompare(titleKey(b)),
    progress: (a, b) =>
      (progress.get(b.bookId)?.percent ?? 0) - (progress.get(a.bookId)?.percent ?? 0),
  }
  return found.toSorted(compare[sort])
}
