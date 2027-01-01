import { useSyncExternalStore } from 'react'
import { ImportError, importFile, isBookFile, persistStorage } from '../../books/local.ts'

export interface Upload {
  key: string
  name: string
  state: 'working' | 'added' | 'exists' | 'error'
  message?: string
  bookId?: string
}

/** Kept outside the page, so files go on being read while the user looks elsewhere. */
let uploads: Upload[] = []
const listeners = new Set<() => void>()

const set = (next: Upload[]) => {
  uploads = next
  for (const f of listeners) f()
}
const update = (key: string, patch: Partial<Upload>) =>
  set(uploads.map((u) => (u.key === key ? { ...u, ...patch } : u)))

const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
export const useUploads = () => useSyncExternalStore(subscribe, () => uploads)

export const clearUploads = () => set(uploads.filter((u) => u.state === 'working'))

const upload = (f: File, rest: Pick<Upload, 'state' | 'message'>): Upload => ({
  key: crypto.randomUUID(),
  name: f.name,
  ...rest,
})

export async function uploadFiles(files: File[]) {
  const books = files
    .filter(isBookFile)
    .map((file) => ({ file, row: upload(file, { state: 'working' }) }))
  const others = files
    .filter((f) => !isBookFile(f))
    .map((f) => upload(f, { state: 'error', message: 'Not an EPUB, PDF, Markdown or text file.' }))
  set([...books.map((b) => b.row), ...others, ...uploads])
  if (books.length) void persistStorage()
  // One at a time: parsing is heavy, and the rows fill in as each finishes.
  for (const { file, row } of books) {
    try {
      const result = await importFile(file)
      update(row.key, {
        state: result.status,
        bookId: result.id,
        name: result.title,
        message: result.status === 'exists' ? 'Already in your library.' : undefined,
      })
    } catch (e) {
      update(row.key, {
        state: 'error',
        message: e instanceof ImportError ? e.message : `Couldn't import: ${(e as Error).message}`,
      })
    }
  }
}

/** Everything readable in a folder and the folders inside it; the rest is passed over. */
export const uploadFolder = (files: File[]) =>
  uploadFiles(
    files
      .filter(isBookFile)
      .toSorted((a, b) => a.webkitRelativePath.localeCompare(b.webkitRelativePath)),
  )
