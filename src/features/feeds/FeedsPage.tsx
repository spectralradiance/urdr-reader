import { Plus, RefreshCw, Rss, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { Article, Source } from '../../db/db.ts'
import { addSource, removeSource } from '../../feeds/engine.ts'
import { useArticles, useAutoRefresh, useSources, useUnreadCounts } from '../../feeds/hooks.ts'
import { timeAgo } from '../../lib/format.ts'
import { Spinner } from '../../ui/AppShell.tsx'

export function FeedsPage() {
  const [params, setParams] = useSearchParams()
  const sourceId = params.get('source') ?? undefined
  const sources = useSources()
  const articles = useArticles(sourceId)
  const { refreshing, refreshNow } = useAutoRefresh()

  const byId = new Map(sources?.map((s) => [s.id, s]))
  const current = sourceId ? byId.get(sourceId) : undefined
  const failing = (sources ?? []).filter((s) => s.lastError && (!sourceId || s.id === sourceId))

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[1fr_300px]">
      <section className="min-w-0">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate font-serif text-3xl">{current?.title ?? 'Feeds'}</h1>
            <p className="mt-1 text-sm text-muted">
              {current
                ? (current.description ?? 'Newest first.')
                : 'Newest first, from everything you follow. No algorithm.'}
            </p>
          </div>
          {sources && sources.length > 0 && (
            <button
              type="button"
              onClick={refreshNow}
              disabled={refreshing}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
              aria-label="Refresh feeds"
              title="Refresh feeds"
            >
              <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
            </button>
          )}
        </div>

        {failing.map((s) => (
          <p key={s.id} className="mb-3 rounded border border-border p-3 text-sm text-muted">
            Couldn't refresh {s.title}: {s.lastError}
          </p>
        ))}

        {sources === undefined || articles === undefined ? (
          <Spinner />
        ) : sources.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center text-muted">
            <Rss className="mx-auto mb-3 size-6" aria-hidden />
            <p className="font-medium text-fg">No feeds yet</p>
            <p className="mt-2 text-sm">
              Follow a newsletter, blog or news site. Its articles are read here, in full when the
              feed carries them.
            </p>
          </div>
        ) : articles.length === 0 ? (
          <p className="text-sm text-muted">{refreshing ? 'Fetching…' : 'Nothing here yet.'}</p>
        ) : (
          <ul className="divide-y divide-border">
            {articles.map((a) => (
              <ArticleRow
                key={a.id}
                article={a}
                source={byId.get(a.sourceId)}
                showSource={!sourceId}
              />
            ))}
          </ul>
        )}
      </section>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <SourceManager
          sources={sources}
          selected={sourceId}
          onSelect={(id) => setParams(id ? { source: id } : {})}
        />
      </aside>
    </div>
  )
}

function ArticleRow({
  article: a,
  source,
  showSource,
}: {
  article: Article
  source?: Source
  showSource: boolean
}) {
  const unread = !a.readAt
  return (
    <li>
      <Link to={`/feeds/${a.id}`} className="group flex gap-4 py-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            {unread && <span className="size-1.5 rounded-full bg-accent" aria-label="Unread" />}
            {showSource && source && <span className="truncate">{source.title}</span>}
            {showSource && source && <span aria-hidden>·</span>}
            {a.author && !showSource && <span className="truncate">{a.author}</span>}
            {a.author && !showSource && <span aria-hidden>·</span>}
            <time dateTime={new Date(a.publishedAt).toISOString()}>
              {timeAgo(new Date(a.publishedAt).toISOString())}
            </time>
          </p>
          <h3
            className={`mt-1 font-serif text-lg leading-snug group-hover:underline ${unread ? 'font-semibold' : 'text-muted'}`}
          >
            {a.title ?? 'Untitled'}
          </h3>
          {a.summary && <p className="mt-1 line-clamp-2 text-sm text-muted">{a.summary}</p>}
        </div>
        {a.image && (
          <img
            src={a.image}
            alt=""
            loading="lazy"
            className="mt-1 h-20 w-28 shrink-0 rounded object-cover"
          />
        )}
      </Link>
    </li>
  )
}

const rowClass = (active: boolean) =>
  `flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-left ${active ? 'bg-surface-2 font-medium' : 'hover:bg-surface-2'}`

function SourceManager({
  sources,
  selected,
  onSelect,
}: {
  sources: Source[] | undefined
  selected: string | undefined
  onSelect: (id: string | undefined) => void
}) {
  const unread = useUnreadCounts()
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!input.trim()) return
    setBusy(true)
    setError(null)
    try {
      const source = await addSource(input)
      setInput('')
      onSelect(source.id)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const total = [...(unread?.values() ?? [])].reduce((a, b) => a + b, 0)

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <form onSubmit={add} className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Site, feed or Substack name"
          aria-label="Site, feed address or Substack name"
          className="min-w-0 flex-1 rounded-md border border-border bg-bg px-3 py-2 text-sm focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="grid size-9 shrink-0 place-items-center rounded-md bg-accent text-accent-fg disabled:opacity-50"
          aria-label="Follow"
        >
          {busy ? (
            <RefreshCw className="size-4 animate-spin" aria-hidden />
          ) : (
            <Plus className="size-4" aria-hidden />
          )}
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
      <p className="mt-2 text-xs text-muted">
        Paste a site's address and Urdr finds its feed. A bare name like <code>astralcodexten</code>{' '}
        means a Substack.
      </p>

      {sources && sources.length > 0 && (
        <ul className="mt-4 space-y-0.5 text-sm">
          <li className="flex">
            <button
              type="button"
              onClick={() => onSelect(undefined)}
              className={rowClass(!selected)}
            >
              <span className="flex-1">All feeds</span>
              {total > 0 && <span className="text-xs text-muted">{total}</span>}
            </button>
          </li>
          {sources.map((s) => (
            <li key={s.id} className="group flex items-center">
              <button
                type="button"
                onClick={() => onSelect(s.id)}
                className={rowClass(selected === s.id)}
              >
                {s.icon ? (
                  <img src={s.icon} alt="" className="size-4 shrink-0 rounded-sm" loading="lazy" />
                ) : (
                  <Rss className="size-4 shrink-0 text-muted" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
                {!!unread?.get(s.id) && (
                  <span className="text-xs text-muted">{unread.get(s.id)}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!confirm(`Unfollow ${s.title}? Its saved articles are removed too.`)) return
                  if (selected === s.id) onSelect(undefined)
                  void removeSource(s.id)
                }}
                className="ml-1 grid size-6 shrink-0 place-items-center rounded text-muted opacity-0 group-hover:opacity-100 hover:text-fg focus:opacity-100"
                aria-label={`Unfollow ${s.title}`}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
