import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { isSavedCopy, savedCopyName } from '../../books/saved.ts'
import { inDesktopApp } from '../../fylgja/storage/folderFileStore.ts'
import type { Recording } from './listener.ts'
import { isTimings } from './timings.ts'

export const resourceUrl = (name: string) => `/resources/${encodeURIComponent(name)}`
const headers = { 'x-urdr': '1' }

/** The saved copies that have a recording to listen to with them, by file name. */
export function useRecordedCopies(): ReadonlySet<string> {
  const { data } = useQuery({
    queryKey: ['recorded-copies'],
    enabled: inDesktopApp(),
    queryFn: async () => {
      const answer = await fetch('/resources', { headers })
      return new Set(answer.ok ? ((await answer.json()) as string[]) : [])
    },
  })
  return data ?? NONE
}
const NONE: ReadonlySet<string> = new Set()

/** The recording a saved copy is the text of, and when each word of it is said. */
export function useRecordingOf(book: { id: string; title: string; authors: string[] }) {
  const { id, title } = book
  const by = book.authors.join(', ') || undefined
  const { data: timings } = useQuery({
    queryKey: ['recording-of', id],
    enabled: isSavedCopy(id) && inDesktopApp(),
    queryFn: async () => {
      const name = savedCopyName(id)
      const listed = await fetch('/resources', { headers })
      if (!listed.ok || !((await listed.json()) as string[]).includes(name)) return null
      const answer = await fetch(resourceUrl(`${name}.words.json`), { headers })
      const found: unknown = answer.ok ? await answer.json() : null
      return isTimings(found) && found.parts.every((p) => p.audio) ? found : null
    },
  })
  const recording = useMemo<Recording | null>(
    () =>
      timings
        ? {
            id,
            title,
            by,
            page: `/read/${id}`,
            tracks: timings.parts.map((p) => resourceUrl(p.audio!)),
          }
        : null,
    [timings, id, title, by],
  )
  return { recording, timings: timings ?? null }
}
