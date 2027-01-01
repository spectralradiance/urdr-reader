import { ArrowLeft, ExternalLink, Headphones } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router'
import { prepareArticle } from '../../feeds/article.ts'
import { markRead } from '../../feeds/engine.ts'
import { useArticle } from '../../feeds/hooks.ts'
import { articlePath, sourcePath } from '../../feeds/paths.ts'
import { NotFound, Spinner } from '../../ui/AppShell.tsx'
import { tabsHeight, useTabTitle } from '../../ui/tabs.ts'
import { offsetsToRange } from '../quotes/quotes.ts'
import { FONTS, useSettings } from '../reader/settings.ts'
import type { Segment } from '../tts/segments.ts'
import { SpeechPlayer } from '../tts/SpeechPlayer.tsx'
import { useSpeech } from '../tts/useSpeech.ts'
import { Episode } from './Episode.tsx'

/** One article, read in-app with the reader's typography. */
export function ArticlePage() {
  const { articleId } = useParams()
  const { pathname } = useLocation()
  const data = useArticle(articleId)
  const [settings] = useSettings()
  const article = data?.article
  const source = data?.source
  useTabTitle(article?.title)

  useEffect(() => {
    if (article && !article.readAt) void markRead(article.id)
  }, [article])

  const contentHtml = article?.contentHtml
  const url = article?.url
  const html = useMemo(
    () => (contentHtml ? prepareArticle(contentHtml, url) : ''),
    [contentHtml, url],
  )

  // Read aloud: follow the sentence by scrolling when it leaves the screen.
  const contentRef = useRef<HTMLDivElement>(null)
  const [speaking, setSpeaking] = useState(false)
  const follow = (seg: Segment) => {
    const content = contentRef.current
    if (!content) return
    const range = offsetsToRange(content, {
      start: { block: seg.block, offset: seg.start },
      end: { block: seg.block, offset: seg.end },
    })
    const rect = range?.getBoundingClientRect()
    if (!rect) return
    if (rect.top < tabsHeight() + 64 || rect.bottom > window.innerHeight - 96)
      window.scrollBy({ top: rect.top - window.innerHeight / 3, behavior: 'smooth' })
  }
  const speech = useSpeech(contentRef, html, {
    title: article?.title ?? 'Article',
    artist: source?.title,
    onSegment: follow,
    onEnd: () => setSpeaking(false),
  })
  const toggleSpeech = () => {
    if (speaking) {
      speech.close()
      setSpeaking(false)
      return
    }
    setSpeaking(true)
    speech.play(firstVisibleBlock(contentRef.current))
  }

  if (data === undefined) return <Spinner />
  if (!article) return <NotFound />
  // Episodes used to be under /feeds, where open tabs and the history may still have them.
  const home = articlePath(article.id, source)
  if (pathname !== home) return <Navigate to={home} replace />

  const vars = {
    '--reader-font': FONTS[settings.font].stack,
    '--reader-size': `${settings.size}px`,
    '--reader-leading': settings.leading,
    '--reader-align': settings.justify ? 'justify' : 'start',
    '--reader-hyphens': settings.justify ? 'auto' : 'manual',
    maxWidth: `calc(${settings.width} * ${settings.size}px + 32px)`,
  } as CSSProperties
  const published = new Date(article.publishedAt)
  const host = article.url ? new URL(article.url).hostname.replace(/^www\./, '') : undefined

  return (
    <div className="mx-auto px-4 py-8" style={vars}>
      <Link
        to={source ? sourcePath(source) : '/feeds'}
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> {source?.title ?? 'Feeds'}
      </Link>

      <article className="mt-6">
        <header className={article.audio ? 'mb-5' : 'mb-8 border-b border-border pb-6'}>
          <h1 className="font-serif text-3xl leading-tight font-semibold sm:text-4xl">
            {article.title ?? 'Untitled'}
          </h1>
          <p className="mt-3 text-sm text-muted">
            {[article.author, source?.title].filter(Boolean).join(' · ')}
            {' · '}
            <time dateTime={published.toISOString()}>
              {published.toLocaleDateString(undefined, { dateStyle: 'long' })}
            </time>
          </p>
          {html && !article.audio && (
            <button
              type="button"
              onClick={toggleSpeech}
              aria-pressed={speaking}
              className={`mt-4 inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-surface-2 ${speaking ? 'text-accent' : ''}`}
            >
              <Headphones className="size-4" aria-hidden />
              {speaking ? 'Stop listening' : 'Listen'}
            </button>
          )}
        </header>

        {article.audio && <Episode article={article} source={source} notes={html} />}

        {!article.audio && !article.fullText && (
          <p className="mb-6 rounded-lg border border-border bg-surface p-3 text-sm text-muted">
            This feed only includes {html ? 'the start of the article' : 'a link'}. Fetching the
            full text is coming; until then, the rest is on the original page.
          </p>
        )}

        {article.audio ? null : html ? (
          <div
            ref={contentRef}
            className="reader-content article-content"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          article.summary && <p className="reader-content">{article.summary}</p>
        )}

        <footer className="mt-10 border-t border-border pt-4 text-sm text-muted">
          {article.url ? (
            <a
              href={article.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-fg hover:underline"
            >
              Original on {host} <ExternalLink className="size-3.5" aria-hidden />
            </a>
          ) : (
            <span>From {source?.title}</span>
          )}
        </footer>
      </article>

      {speaking && <SpeechPlayer speech={speech} onClose={toggleSpeech} style={{ bottom: 16 }} />}
    </div>
  )
}

/** The first block at least partly on screen, so listening starts where you're reading. */
function firstVisibleBlock(content: HTMLElement | null): number {
  if (!content) return 0
  const i = [...content.children].findIndex(
    (el) => el.getBoundingClientRect().bottom > tabsHeight() + 64,
  )
  return Math.max(0, i)
}
