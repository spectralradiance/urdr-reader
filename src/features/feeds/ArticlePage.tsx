import { ArrowLeft, ExternalLink } from 'lucide-react'
import { useEffect, useMemo, type CSSProperties } from 'react'
import { Link, useParams } from 'react-router'
import { prepareArticle } from '../../feeds/article.ts'
import { markRead } from '../../feeds/engine.ts'
import { useArticle } from '../../feeds/hooks.ts'
import { NotFound, Spinner } from '../../ui/AppShell.tsx'
import { FONTS, useSettings } from '../reader/settings.ts'

/** One article, read in-app with the reader's typography. */
export function ArticlePage() {
  const { articleId } = useParams()
  const data = useArticle(articleId)
  const [settings] = useSettings()
  const article = data?.article
  const source = data?.source

  useEffect(() => {
    if (article && !article.readAt) void markRead(article.id)
  }, [article])

  const contentHtml = article?.contentHtml
  const url = article?.url
  const html = useMemo(
    () => (contentHtml ? prepareArticle(contentHtml, url) : ''),
    [contentHtml, url],
  )

  if (data === undefined) return <Spinner />
  if (!article) return <NotFound />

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
        to={source ? `/feeds?source=${source.id}` : '/feeds'}
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> {source?.title ?? 'Feeds'}
      </Link>

      <article className="mt-6">
        <header className="mb-8 border-b border-border pb-6">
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
        </header>

        {!article.fullText && (
          <p className="mb-6 rounded-lg border border-border bg-surface p-3 text-sm text-muted">
            This feed only includes {html ? 'the start of the article' : 'a link'}. Fetching the
            full text is coming; until then, the rest is on the original page.
          </p>
        )}

        {html ? (
          <div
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
    </div>
  )
}
