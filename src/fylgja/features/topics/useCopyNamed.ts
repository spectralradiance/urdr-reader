import { useMemo } from 'react'
import { isSavedCopy, savedCopyName } from '../../../books/saved.ts'
import type { BookManifest } from '../../../books/types.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { peopleIn } from './topics.ts'

/** A saved copy under the title and people the library has for it, rather than its file's name. */
export function useCopyNamed(book: BookManifest | undefined): BookManifest | undefined {
  const library = useLibrary()
  useLibraryVersion()
  const file = book && isSavedCopy(book.id) ? savedCopyName(book.id) : undefined
  const reading = file ? library.readings().find((r) => r.file === file) : undefined
  const { title, by } = reading ?? {}
  return useMemo(
    () => (book && title ? { ...book, title, authors: by ? peopleIn(by) : [] } : book),
    [book, title, by],
  )
}
