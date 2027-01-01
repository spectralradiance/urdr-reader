import { Hash, Pause, Play, Plus, Podcast, RefreshCw, Rss, Settings2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import type { Article, Heard, Source } from '../../db/db.ts'
import { addSource } from '../../feeds/engine.ts'
import { articlePath, sourcePath } from '../../feeds/paths.ts'
import { parseProfileHandle } from '../../feeds/substackProfile.ts'
import { notFollowed, SUGGESTED_FEEDS, SUGGESTED_PODCASTS } from '../../feeds/suggested.ts'
import {
  useArticles,
  useAutoRefresh,
  useSources,
  useTags,
  useUnreadCounts,
} from '../../feeds/hooks.ts'
import { timeAgo } from '../../lib/format.ts'
import { Spinner } from '../../ui/AppShell.tsx'
import { listener, useListener } from '../listen/listener.ts'
import { lengthOf, recordingOf, useHeard } from './episodes.ts'
import { Suggestions } from './Suggestions.tsx'

/** How many articles are shown at first, and added by "Show older". */
const MANY = 300

/** What's followed, newest first: the podcasts, or everything else. */
export function FeedsPage({ podcasts = false }: { podcasts?: boolean }) {
  const [params, setParams] = useSearchParams()
  const sourceId = params.get('source') ?? undefined
  const tag = sourceId ? undefined : (params.get('tag') ?? undefined)
  const all = useSources()
  const sources = useMemo(
    () => all?.filter((s) => Boolean(s.podcast) === podcasts),
    [all, podcasts],
  )
  const find = params.get('q') ?? ''
  const view = [sourceId, tag, find].join()
  const [more, setMore] = useState({ view, limit: MANY })
  const limit = more.view === view ? more.limit : MANY
  const result = useArticles({ sourceId, tag, podcasts, find }, limit)
  const heard = useHeard()
  const { refreshing, refreshNow } = useAutoRefresh()

  const byId = new Map(sources?.map((s) => [s.id, s]))
  const current = sourceId ? byId.get(sourceId) : undefined
  const failing = (sources ?? []).filter(
    (s) => s.lastError && (sourceId ? s.id === sourceId : tag ? s.tags.includes(tag) : true),
  )
  const suggestions = all && notFollowed(podcasts ? SUGGESTED_PODCASTS : SUGGESTED_FEEDS, all)
  const suggesting = !sourceId && !tag && params.has('suggested')
  const name = podcasts ? 'Podcasts' : 'Feeds'
  const title = suggesting
    ? podcasts
      ? 'Suggested podcasts'
      : 'Suggested feeds'
    : (current?.title ?? (tag ? `#${tag}` : name))
  const subtitle = suggesting
    ? 'Some to start from. Follow any you like.'
    : current
      ? (current.description ?? 'Newest first.')
      : tag
        ? `Newest first, from the ${podcasts ? 'podcasts' : 'feeds'} with this tag.`
        : `Newest first, from every ${podcasts ? 'podcast' : 'feed'} you follow. No algorithm.`

  // A show's page used to be under /feeds, and a feed can become a podcast.
  const elsewhere = sourceId && !current && all?.find((s) => s.id === sourceId)
  if (elsewhere) return <Navigate to={sourcePath(elsewhere)} replace />

  const suggested = suggestions && (
    <Suggestions
      list={suggestions}
      // The list stays for choosing more, though there's now something to show instead.
      onFollow={() => {
        if (!suggesting) setParams({ suggested: '1' }, { replace: true })
      }}
    />
  )
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-8 lg:grid-cols-[1fr_300px]">
      <section className="min-w-0">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate font-serif text-3xl">{title}</h1>
            <p className="mt-1 text-sm text-muted">{subtitle}</p>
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

        {podcasts && current && (
          <input
            type="search"
            value={find}
            onChange={(e) =>
              setParams(
                { source: current.id, ...(e.target.value && { q: e.target.value }) },
                { replace: true },
              )
            }
            placeholder="Find an episode"
            aria-label="Find an episode"
            className="mb-3 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm focus:border-accent focus:outline-none"
          />
        )}

        {failing.map((s) => (
          <p key={s.id} className="mb-3 rounded border border-border p-3 text-sm text-muted">
            Couldn't refresh {s.title}: {s.lastError}
          </p>
        ))}

        {result !== undefined && result.hidden > 0 && (
          <p className="mb-3 text-xs text-muted">
            {result.hidden} {result.hidden === 1 ? 'article is' : 'articles are'} hidden by your{' '}
            <Link to="/feeds/manage#filters" className="underline hover:text-fg">
              filters
            </Link>
            .
          </p>
        )}

        {sources === undefined || suggestions === undefined || result === undefined ? (
          <Spinner />
        ) : suggesting || sources.length === 0 ? (
          <>
            {!suggesting && (
              <>
                <div className="rounded-lg border border-dashed border-border p-8 text-center text-muted">
                  {podcasts ? (
                    <Podcast className="mx-auto mb-3 size-6" aria-hidden />
                  ) : (
                    <Rss className="mx-auto mb-3 size-6" aria-hidden />
                  )}
                  <p className="font-medium text-fg">No {podcasts ? 'podcasts' : 'feeds'} yet</p>
                  <p className="mt-2 text-sm">
                    Follow{' '}
                    {podcasts ? 'a show by its site or link' : 'a newsletter, blog or news site'},
                    or{' '}
                    <Link to="/feeds/manage#import" className="underline hover:text-fg">
                      import an OPML file
                    </Link>
                    .{' '}
                    {podcasts
                      ? 'Episodes play here, and carry on while you read.'
                      : 'Articles are read here, in full when the feed carries them.'}
                  </p>
                </div>
                <h2 className="mt-8 mb-1 font-serif text-xl">Some to start from</h2>
              </>
            )}
            {suggested}
          </>
        ) : result.articles.length === 0 ? (
          <p className="text-sm text-muted">
            {find ? 'No episode has that in it.' : refreshing ? 'Fetching…' : 'Nothing here yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {result.articles.map((a) => (
              <ArticleRow
                key={a.id}
                article={a}
                heard={heard?.get(a.id)}
                source={byId.get(a.sourceId)}
                showSource={!sourceId}
              />
            ))}
          </ul>
        )}
        {!suggesting && result?.articles.length === limit && (
          <button
            type="button"
            onClick={() => setMore({ view, limit: limit + MANY })}
            className="mt-4 text-sm text-muted underline hover:text-fg"
          >
            Show older
          </button>
        )}
      </section>

      <aside className="lg:sticky lg:top-[calc(5rem+var(--tabs)+var(--music,0px))] lg:self-start">
        <Sidebar
          podcasts={podcasts}
          sources={sources}
          suggestions={suggestions?.length ?? 0}
          selected={
            sourceId ? { source: sourceId } : tag ? { tag } : suggesting ? { suggested: '1' } : {}
          }
          onSelect={(next) => setParams(next)}
        />
      </aside>
    </div>
  )
}

function ArticleRow({
  article: a,
  heard,
  source,
  showSource,
}: {
  article: Article
  heard?: Heard
  source?: Source
  showSource: boolean
}) {
  const unread = !a.readAt
  const length = a.audio && lengthOf(a, heard)
  return (
    <li className="flex items-center gap-4">
      <Link to={articlePath(a.id, source)} className="group flex min-w-0 flex-1 gap-4 py-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            {unread && <span className="size-1.5 rounded-full bg-accent" aria-label="Unread" />}
            {showSource && source && <span className="truncate">{source.title}</span>}
            {showSource && source && <span aria-hidden>·</span>}
            {a.author && !showSource && <span className="truncate">{a.author}</span>}
            {a.author && !showSource && <span aria-hidden>·</span>}
            <time dateTime={new Date(a.publishedAt).toISOString()} className="shrink-0">
              {timeAgo(new Date(a.publishedAt).toISOString())}
            </time>
            {length && <span className="shrink-0">· {length}</span>}
          </p>
          <h3
            className={`mt-1 font-serif text-lg leading-snug group-hover:underline ${unread ? 'font-semibold' : 'text-muted'}`}
          >
            {a.title ?? 'Untitled'}
          </h3>
          {a.summary && <p className="mt-1 line-clamp-2 text-sm text-muted">{a.summary}</p>}
        </div>
        {a.image && !a.audio && (
          <img
            src={a.image}
            alt=""
            loading="lazy"
            className="mt-1 h-20 w-28 shrink-0 rounded object-cover"
          />
        )}
      </Link>
      {a.audio && <ListenButton article={a} source={source} />}
    </li>
  )
}

function ListenButton({ article, source }: { article: Article; source?: Source }) {
  const { recording, playing } = useListener()
  const on = playing && recording?.id === article.id
  const Icon = on ? Pause : Play
  return (
    <button
      type="button"
      onClick={() => {
        if (on) return listener.pause()
        // The page may already have it from the copy its transcript was made from.
        const here = recording?.id === article.id ? recording : recordingOf(article, source)
        if (here) void listener.play(here)
      }}
      aria-label={`${on ? 'Pause' : 'Listen to'} ${article.title ?? 'this episode'}`}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-surface-2 ${on ? 'text-accent' : ''}`}
    >
      <Icon className="size-4" aria-hidden />{' '}
      <span className="max-sm:hidden">{on ? 'Pause' : 'Listen'}</span>
    </button>
  )
}

type Selection = { source?: string; tag?: string; suggested?: string }

const rowClass = (active: boolean) =>
  `flex w-full min-w-0 items-center gap-2 rounded px-2 py-1.5 text-left ${active ? 'bg-surface-2 font-medium' : 'hover:bg-surface-2'}`

function Count({ n }: { n: number | undefined }) {
  return n ? <span className="text-xs text-muted">{n}</span> : null
}

function Sidebar({
  podcasts,
  sources,
  suggestions,
  selected,
  onSelect,
}: {
  podcasts: boolean
  sources: Source[] | undefined
  /** How many suggestions aren't followed yet. */
  suggestions: number
  selected: Selection
  onSelect: (next: Selection) => void
}) {
  const unread = useUnreadCounts()
  const tags = useTags()?.filter((t) => sources?.some((s) => s.tags.includes(t)))
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!input.trim()) return
    // A Substack profile (substack.com/@name or @name) is a list of publications, not a feed.
    const profile = input.includes('@') ? parseProfileHandle(input) : null
    if (profile) {
      void navigate(`/feeds/manage?substack=${encodeURIComponent(profile)}#substack`)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const source = await addSource(input)
      setInput('')
      // A show added from Feeds opens in Podcasts, and the other way round.
      void navigate(sourcePath(source))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const total = (sources ?? []).reduce((sum, s) => sum + (unread?.get(s.id) ?? 0), 0)
  const tagCount = (tag: string) =>
    (sources ?? [])
      .filter((s) => s.tags.includes(tag))
      .reduce((sum, s) => sum + (unread?.get(s.id) ?? 0), 0)

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <form onSubmit={add} className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={podcasts ? 'Site or podcast link' : 'Site or feed address'}
          aria-label="Site, feed address, Apple Podcasts link or Substack name"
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
        {podcasts ? (
          <>Paste a show's site, its feed or its Apple Podcasts link.</>
        ) : (
          <>
            Paste a site's address and Urdr finds its feed. A bare name like{' '}
            <code>astralcodexten</code> means a Substack.
          </>
        )}
      </p>

      {sources && sources.length > 0 && (
        <nav className="mt-4 space-y-4 text-sm" aria-label={podcasts ? 'Shows' : 'Sources'}>
          <button
            type="button"
            onClick={() => onSelect({})}
            className={rowClass(!selected.source && !selected.tag && !selected.suggested)}
          >
            <span className="flex-1">{podcasts ? 'All podcasts' : 'All feeds'}</span>
            <Count n={total} />
          </button>

          {tags && tags.length > 0 && (
            <div>
              <h2 className="mb-1 px-2 text-xs font-medium tracking-wide text-muted uppercase">
                Tags
              </h2>
              <ul className="space-y-0.5">
                {tags.map((t) => (
                  <li key={t}>
                    <button
                      type="button"
                      onClick={() => onSelect({ tag: t })}
                      className={rowClass(selected.tag === t)}
                    >
                      <Hash className="size-4 shrink-0 text-muted" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{t}</span>
                      <Count n={tagCount(t)} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h2 className="mb-1 px-2 text-xs font-medium tracking-wide text-muted uppercase">
              {podcasts ? 'Shows' : 'Sources'}
            </h2>
            <ul className="space-y-0.5">
              {sources.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onSelect({ source: s.id })}
                    className={rowClass(selected.source === s.id)}
                  >
                    {s.icon ? (
                      <img
                        src={s.icon}
                        alt=""
                        className="size-4 shrink-0 rounded-sm"
                        loading="lazy"
                      />
                    ) : (
                      <Rss className="size-4 shrink-0 text-muted" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
                    <Count n={unread?.get(s.id)} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      )}

      {sources && sources.length > 0 && suggestions > 0 && (
        <button
          type="button"
          onClick={() => onSelect({ suggested: '1' })}
          className={`mt-4 text-sm ${rowClass(Boolean(selected.suggested))}`}
        >
          <Plus className="size-4 shrink-0 text-muted" aria-hidden />
          {podcasts ? 'Suggested podcasts' : 'Suggested feeds'}
        </button>
      )}
      <Link
        to="/feeds/manage"
        className="mt-4 flex items-center gap-2 border-t border-border px-2 pt-3 text-sm text-muted hover:text-fg"
      >
        <Settings2 className="size-4" aria-hidden /> Manage feeds, tags and filters
      </Link>
    </div>
  )
}
