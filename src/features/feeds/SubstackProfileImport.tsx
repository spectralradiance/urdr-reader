import { useQuery } from '@tanstack/react-query'
import { Check, RefreshCw, Rss } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Source } from '../../db/db.ts'
import { importSources, refreshAll } from '../../feeds/engine.ts'
import { fetchSubstackProfile, parseProfileHandle } from '../../feeds/substackProfile.ts'

const field =
  'rounded-md border border-border bg-bg px-2.5 py-1.5 text-sm focus:border-accent focus:outline-none'

/** Look up a Substack profile and follow the publications it shows publicly. */
export function SubstackProfileImport({
  sources,
  initialHandle,
}: {
  sources: Source[]
  initialHandle?: string
}) {
  const [input, setInput] = useState(initialHandle ? `@${initialHandle}` : '')
  const [handle, setHandle] = useState(initialHandle)
  const [inputError, setInputError] = useState<string | null>(null)
  // Everything not yet followed starts ticked, so keep what the reader unticks.
  const [unticked, setUnticked] = useState<Set<string>>(new Set())
  const [tag, setTag] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  const query = useQuery({
    queryKey: ['substack-profile', handle],
    queryFn: () => fetchSubstackProfile(handle!),
    enabled: !!handle,
    staleTime: 5 * 60_000,
    retry: false,
  })
  const profile = handle ? query.data : undefined

  const following = new Set(sources.map((s) => s.feedUrl))
  const selectable = profile?.publications.filter((p) => !following.has(p.feedUrl)) ?? []
  const chosen = selectable.filter((p) => !unticked.has(p.feedUrl))

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const next = parseProfileHandle(input)
    setMessage(null)
    setUnticked(new Set())
    setInputError(next ? null : 'Paste a profile address like substack.com/@name, or just @name.')
    setHandle(next ?? undefined)
  }

  const follow = async () => {
    const added = await importSources(
      chosen.map((p) => ({
        title: p.name,
        xmlUrl: p.feedUrl,
        htmlUrl: p.siteUrl,
        icon: p.logo,
        tags: tag.trim() ? [tag] : [],
      })),
    )
    setMessage(`Following ${added} more ${added === 1 ? 'publication' : 'publications'}.`)
    setHandle(undefined)
    if (added) void refreshAll()
  }

  const toggle = (url: string) =>
    setUnticked((prev) => {
      const next = new Set(prev)
      if (next.has(url)) next.delete(url)
      else next.add(url)
      return next
    })

  const error = inputError ?? (handle && query.error ? query.error.message : null)

  return (
    <div>
      <form onSubmit={onSubmit} className="flex flex-wrap gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="substack.com/@name"
          aria-label="Substack profile address or handle"
          className={`${field} min-w-0 flex-1 basis-48`}
        />
        <button
          type="submit"
          disabled={query.isFetching}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-sm hover:bg-surface-2 disabled:opacity-50"
        >
          {query.isFetching && <RefreshCw className="size-4 animate-spin" aria-hidden />} Look up
        </button>
      </form>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {message && <p className="mt-2 text-sm text-muted">{message}</p>}

      {profile && (
        <div className="mt-3 rounded-lg border border-border bg-surface p-3 text-sm">
          {profile.publications.length === 0 ? (
            <p className="text-muted">
              {profile.name} doesn't show any publications on their profile.
            </p>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <p>
                  <span className="font-medium">{profile.name}</span>{' '}
                  <span className="text-muted">
                    reads {profile.publications.length}{' '}
                    {profile.publications.length === 1 ? 'publication' : 'publications'}
                  </span>
                </p>
                {selectable.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setUnticked(
                        chosen.length === selectable.length
                          ? new Set(selectable.map((p) => p.feedUrl))
                          : new Set(),
                      )
                    }
                    className="text-xs text-muted underline hover:text-fg"
                  >
                    {chosen.length === selectable.length ? 'Select none' : 'Select all'}
                  </button>
                )}
              </div>
              <ul className="max-h-80 space-y-0.5 overflow-y-auto">
                {profile.publications.map((p) => {
                  const already = following.has(p.feedUrl)
                  return (
                    <li key={p.feedUrl}>
                      <label
                        className={`flex items-center gap-2 rounded px-1 py-1 ${already ? 'text-muted' : 'cursor-pointer hover:bg-surface-2'}`}
                      >
                        {already ? (
                          <Check className="size-4 shrink-0" aria-hidden />
                        ) : (
                          <input
                            type="checkbox"
                            checked={!unticked.has(p.feedUrl)}
                            onChange={() => toggle(p.feedUrl)}
                            className="size-4 shrink-0 accent-[var(--accent)]"
                          />
                        )}
                        {p.logo ? (
                          <img
                            src={p.logo}
                            alt=""
                            className="size-5 shrink-0 rounded-sm"
                            loading="lazy"
                          />
                        ) : (
                          <Rss className="size-5 shrink-0 text-muted" aria-hidden />
                        )}
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        <span className="truncate text-xs text-muted">
                          {already ? 'following' : new URL(p.siteUrl).hostname}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
              {profile.truncated && (
                <p className="mt-2 text-xs text-muted">
                  Substack only shares part of this list, so some may be missing.
                </p>
              )}
              {selectable.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <input
                    value={tag}
                    onChange={(e) => setTag(e.target.value)}
                    placeholder="Tag them (optional)"
                    aria-label="Tag for these publications"
                    className={`${field} w-44`}
                  />
                  <button
                    type="button"
                    onClick={follow}
                    disabled={chosen.length === 0}
                    className="ml-auto rounded-md bg-accent px-3 py-1.5 font-medium text-accent-fg disabled:opacity-50"
                  >
                    Follow {chosen.length}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
