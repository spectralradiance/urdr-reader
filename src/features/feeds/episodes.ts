import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { escapeHtml } from '../../books/textBook.ts'
import { db, type Article, type Heard, type Source } from '../../db/db.ts'
import { prepareArticle } from '../../feeds/article.ts'
import { articlePath } from '../../feeds/paths.ts'
import { inDesktopApp } from '../../fylgja/storage/folderFileStore.ts'
import { readingTime } from '../../lib/format.ts'
import type { Recording } from '../listen/listener.ts'
import type { SpeechStatus } from '../listen/speechTypes.ts'
import { isTimings, readTranscript, type Timings } from '../listen/timings.ts'
import { asMarkdown } from '../listen/transcriptText.ts'

const headers = { 'x-urdr': '1' }

/** An episode as something to listen to; `made` when it has a copy here that its words fit. */
export function recordingOf(
  article: Article,
  source: Source | undefined,
  made = false,
): Recording | null {
  if (!article.audio) return null
  return {
    id: article.id,
    title: article.title ?? 'Untitled',
    by: source?.title,
    picture: article.image ?? source?.icon,
    page: articlePath(article.id, source),
    tracks: [made ? `/speech/${article.id}/audio` : article.audio.url],
  }
}

export const minutes = (seconds: number) => readingTime(seconds / 60, 1)

/** "34 min", "12 min left", or that it was heard to the end. */
export function lengthOf(article: Article, heard: Heard | undefined): string | null {
  if (heard?.done) return 'Heard'
  if (heard && heard.seconds > 30) return `${minutes(heard.length - heard.seconds)} left`
  return article.audio?.seconds ? minutes(article.audio.seconds) : null
}

export const useHeard = () =>
  useLiveQuery(async () => new Map((await db.heard.toArray()).map((h) => [h.id, h])), [])

const TIMED = [/vtt/i, /subrip|srt/i, /json/i]

/** The show's own words for an episode: with their times if it gives them, or only as text. */
async function fromShow(article: Article): Promise<{ timings?: Timings; html?: string } | null> {
  const offered = article.transcripts ?? []
  const get = async (url: string) => {
    const answer = await fetch(`/proxy/transcript?${new URLSearchParams({ url })}`)
    if (!answer.ok) throw new Error(await answer.text())
    return answer.text()
  }
  for (const kind of TIMED)
    for (const t of offered)
      if (kind.test(t.type) || (!t.type && kind.test(t.url)))
        try {
          return { timings: readTranscript(await get(t.url)) }
        } catch {
          // Another kind of file may do.
        }
  for (const t of offered) {
    if (!/html|plain/.test(t.type)) continue
    const text = await get(t.url)
    const html = /html/.test(t.type)
      ? prepareArticle(text, t.url)
      : text
          .split(/\n\s*\n/)
          .map((p) => `<p>${escapeHtml(p)}</p>`)
          .join('')
    if (html.trim()) return { html: inBlocks(html) }
  }
  return null
}

/** Some shows' files are one long run of text and line breaks. */
const inBlocks = (html: string) => (/<(p|div|h\d)\b/i.test(html) ? html : `<div>${html}</div>`)

/** What's being written down here, looked at each second while something is. */
export function useSpeechStatus() {
  return useQuery({
    queryKey: ['speech'],
    enabled: inDesktopApp(),
    queryFn: async (): Promise<SpeechStatus> => {
      const answer = await fetch('/speech', { headers })
      if (!answer.ok) throw new Error(await answer.text())
      return answer.json() as Promise<SpeechStatus>
    },
    refetchInterval: ({ state }) =>
      state.data?.jobs.some((j) => j.stage !== 'done' && j.stage !== 'failed') ? 1000 : false,
  })
}

/** An episode's words, and the making of them. Only the desktop app can fetch or make them. */
export function useTranscript(article: Article | undefined) {
  const client = useQueryClient()
  const id = article?.id
  const enabled = inDesktopApp() && Boolean(article?.audio)
  const { data: speech } = useSpeechStatus()
  const job = speech?.jobs.find((j) => j.id === id)
  const made = useQuery({
    queryKey: ['made-transcript', id],
    enabled,
    queryFn: async () => {
      const answer = await fetch(`/speech/${id}/words`, { headers })
      const found: unknown = answer.ok ? await answer.json() : null
      return isTimings(found) ? found : null
    },
  })
  const finished = job?.stage === 'done'
  useEffect(() => {
    if (finished) void client.invalidateQueries({ queryKey: ['made-transcript', id] })
  }, [finished, client, id])
  const shows = useQuery({
    queryKey: ['shows-transcript', id],
    enabled: enabled && Boolean(article?.transcripts?.length),
    staleTime: Infinity,
    retry: false,
    queryFn: () => fromShow(article!),
  })

  return {
    /** Whether to look for words at all. */
    enabled,
    loading: enabled && (made.isLoading || shows.isLoading),
    timings: made.data ?? shows.data?.timings ?? null,
    /** The show's text without times, when there's nothing better. */
    html: shows.data?.html ?? null,
    made: Boolean(made.data),
    speech,
    job,
    make: async () => {
      if (!article?.audio) return
      const answer = await fetch('/speech', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id,
          url: article.audio.url,
          title: article.title,
        }),
      })
      if (!answer.ok) throw new Error(await answer.text())
      await client.invalidateQueries({ queryKey: ['speech'] })
    },
    remove: async () => {
      await fetch(`/speech/${id}`, { method: 'DELETE', headers })
      await client.invalidateQueries({ queryKey: ['speech'] })
      await client.invalidateQueries({ queryKey: ['made-transcript', id] })
    },
    /** Saves the text, its times and the recording among the library's resources. Returns the text's name. */
    keep: async (timings: Timings) => {
      const source = await db.sources.get(article!.sourceId)
      const title = article!.title ?? 'Episode'
      const answer = await fetch(`/speech/${id}/keep`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: title,
          url: article!.audio!.url,
          text: asMarkdown(timings, {
            title,
            show: source?.title,
            date: article!.publishedAt,
            url: article!.url,
          }),
          timings,
        }),
      })
      if (!answer.ok) throw new Error(await answer.text())
      const { file } = (await answer.json()) as { file: string }
      await client.invalidateQueries({ queryKey: ['recorded-copies'] })
      return file
    },
  }
}
