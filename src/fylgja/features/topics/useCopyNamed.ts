import { useMemo } from 'react'
import { isSavedCopy, savedCopyName } from '../../../books/saved.ts'
import type { BookManifest } from '../../../books/types.ts'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { Reading } from '../../model/types.ts'
import { peopleIn } from './topics.ts'

/** What the library has on a saved copy: its title, whose it is, what kind of thing. */
export function useReadingOf(id: string | undefined): Reading | undefined {
  const library = useLibrary()
  useLibraryVersion()
  const file = id && isSavedCopy(id) ? savedCopyName(id) : undefined
  return file ? library.readings().find((r) => r.file === file) : undefined
}

/** A saved copy under the title and people the library has for it, rather than its file's name. */
export function useCopyNamed(book: BookManifest | undefined): BookManifest | undefined {
  const { title, by } = useReadingOf(book?.id) ?? {}
  return useMemo(
    () => (book && title ? { ...book, title, authors: by ? peopleIn(by) : [] } : book),
    [book, title, by],
  )
}
