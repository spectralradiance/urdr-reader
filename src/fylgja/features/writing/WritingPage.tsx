import { ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import {
  ARTICLE_STAGES,
  type ArticleGoal,
  type ArticleSource,
  type ArticleStage,
} from '../../model/types.ts'
import { fieldClass } from '../../ui/controls.tsx'
import { SavedCopy } from '../../ui/SavedCopy.tsx'
import { ArticleDialog, ResourceDialog } from './WritingDialogs.tsx'

const STAGE_LABEL: Record<ArticleStage, string> = {
  idea: 'Ideas',
  writing: 'Writing now',
  written: 'Written',
}
const STAGE_ORDER: ArticleStage[] = ['writing', 'idea', 'written']
const resources = (n: number) => `${n} ${n === 1 ? 'resource' : 'resources'}`
const quiet = 'underline text-[var(--muted)] hover:text-[var(--fg)]'

/** Articles the user means to write, each with the books and readings it's to draw on. */
export function WritingPage() {
  const library = useLibrary()
  useLibraryVersion()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const articles = library.articles()
  const openId = params.get('article')
  const show = (id: string | null) => setParams(id ? { article: id } : {}, { replace: true })

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Writing</h1>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-fg)]"
        >
          <Plus aria-hidden size={16} />
          New article
        </button>
      </div>
      {articles.length === 0 && (
        <p className="mt-6 text-[var(--muted)]">
          Nothing here yet. An article starts with a topic and something to draw on: a book in your
          library, or an essay, poem or talk from anywhere.
        </p>
      )}
      {STAGE_ORDER.map((stage) => {
        const group = articles.filter((a) => a.stage === stage)
        if (group.length === 0) return null
        return (
          <section key={stage} className="mt-8">
            <h2 className="mb-2 font-semibold">{STAGE_LABEL[stage]}</h2>
            <ul className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--surface)]">
              {group.map((a) => (
                <li key={a.id}>
                  <Article
                    article={a}
                    open={a.id === openId}
                    onToggle={() => show(a.id === openId ? null : a.id)}
                  />
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {adding && <ArticleDialog onClose={() => setAdding(false)} onSaved={show} />}
    </div>
  )
}

function Article({
  article,
  open,
  onToggle,
}: {
  article: ArticleGoal
  open: boolean
  onToggle: () => void
}) {
  const library = useLibrary()
  const [dialog, setDialog] = useState<'edit' | 'resource' | null>(null)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const attempt = (work: Promise<unknown>) =>
    void work.then(
      () => setError(null),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    )
  const setSources = (sources: ArticleSource[]) =>
    attempt(library.saveArticle(article.id, { sources }))
  const id = `article-${article.id}`

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className="flex w-full items-center gap-2 px-3 py-3 text-left hover:bg-[var(--surface-2)]"
      >
        <ChevronRight
          aria-hidden
          size={16}
          className={`shrink-0 text-[var(--muted)] ${open ? 'rotate-90' : ''}`}
        />
        <span className="min-w-0 flex-1 font-medium">{article.title}</span>
        <span className="shrink-0 text-xs text-[var(--muted)]">
          {resources(article.sources.length)}
        </span>
      </button>
      {open && (
        <div id={id} className="px-3 pb-4 pl-9 text-sm">
          {article.about && <p className="mb-3 whitespace-pre-wrap">{article.about}</p>}
          {article.sources.length > 0 ? (
            <ul aria-label="Resources" className="space-y-1.5">
              {article.sources.map((s) => (
                <Source
                  key={s.id}
                  source={s}
                  onUse={(used) =>
                    setSources(
                      article.sources.map((o) =>
                        o.id === s.id ? { ...o, used: used || undefined } : o,
                      ),
                    )
                  }
                  onRemove={() => setSources(article.sources.filter((o) => o.id !== s.id))}
                  onError={setError}
                />
              ))}
            </ul>
          ) : (
            <p className="text-[var(--muted)]">Nothing to draw on yet.</p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <select
              aria-label={`Where “${article.title}” is`}
              value={article.stage}
              onChange={(e) =>
                attempt(library.saveArticle(article.id, { stage: e.target.value as ArticleStage }))
              }
              className={`${fieldClass} py-1.5`}
            >
              {ARTICLE_STAGES.map((s) => (
                <option key={s} value={s}>
                  {s === 'idea' ? 'Idea' : STAGE_LABEL[s]}
                </option>
              ))}
            </select>
            <button type="button" className="underline" onClick={() => setDialog('resource')}>
              Add a resource
            </button>
            <button type="button" className="underline" onClick={() => setDialog('edit')}>
              Edit
            </button>
            {removing ? (
              <span>
                Remove this article?{' '}
                <button
                  type="button"
                  className="underline"
                  onClick={() => attempt(library.removeArticle(article.id))}
                >
                  Remove
                </button>{' '}
                <button type="button" className="underline" onClick={() => setRemoving(false)}>
                  Keep
                </button>
              </span>
            ) : (
              <button type="button" className={quiet} onClick={() => setRemoving(true)}>
                Remove
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-2">
              {error}
            </p>
          )}
        </div>
      )}
      {dialog === 'edit' && <ArticleDialog article={article} onClose={() => setDialog(null)} />}
      {dialog === 'resource' && (
        <ResourceDialog article={article} onClose={() => setDialog(null)} />
      )}
    </>
  )
}

function Source({
  source,
  onUse,
  onRemove,
  onError,
}: {
  source: ArticleSource
  onUse: (used: boolean) => void
  onRemove: () => void
  onError: (message: string) => void
}) {
  const library = useLibrary()
  const item = source.itemId ? library.getItem(source.itemId) : undefined
  const { file } = source
  const web = source.link && /^https?:\/\//i.test(source.link) ? source.link : undefined
  return (
    <li className="flex items-start gap-2">
      <input
        type="checkbox"
        className="mt-1"
        aria-label={`“${source.title}” is in the article`}
        title="Tick once it’s in the article"
        checked={source.used ?? false}
        onChange={(e) => onUse(e.target.checked)}
      />
      <span className="min-w-0 flex-1">
        {item ? (
          <Link to={`/item/${item.id}`} className="underline">
            {source.title}
          </Link>
        ) : web ? (
          <a href={web} target="_blank" rel="noreferrer" className="underline">
            {source.title}
          </a>
        ) : (
          source.title
        )}
        {source.by && <span className="text-[var(--muted)]">, {source.by}</span>}
        {item && web && (
          <a href={web} target="_blank" rel="noreferrer" className={`ml-2 text-xs ${quiet}`}>
            Link
          </a>
        )}
        <SavedCopy
          file={file}
          className={`ml-2 text-xs ${quiet}`}
          onError={(m) => m && onError(m)}
        />
      </span>
      <button
        type="button"
        aria-label={`Take “${source.title}” off the list`}
        className={`text-xs ${quiet}`}
        onClick={onRemove}
      >
        Remove
      </button>
    </li>
  )
}
