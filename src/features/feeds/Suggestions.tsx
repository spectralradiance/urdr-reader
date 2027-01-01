import { Plus, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { addSource } from '../../feeds/engine.ts'
import type { Suggestion } from '../../feeds/suggested.ts'

/** Feeds to follow with one press. Each leaves the list once it's followed. */
export function Suggestions({ list, onFollow }: { list: Suggestion[]; onFollow?: () => void }) {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [errors, setErrors] = useState<Record<string, string>>({})

  const follow = async ({ feedUrl }: Suggestion) => {
    onFollow?.()
    setBusy((b) => new Set(b).add(feedUrl))
    setErrors((e) => ({ ...e, [feedUrl]: '' }))
    try {
      await addSource(feedUrl)
    } catch (err) {
      setErrors((e) => ({ ...e, [feedUrl]: (err as Error).message }))
    } finally {
      setBusy((b) => new Set([...b].filter((url) => url !== feedUrl)))
    }
  }

  if (!list.length) return <p className="text-sm text-muted">You follow all of these.</p>
  return (
    <ul className="divide-y divide-border">
      {list.map((s) => (
        <li key={s.feedUrl} className="flex items-center gap-4 py-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-serif text-lg leading-snug">{s.title}</h3>
            <p className="text-sm text-muted">{s.about}</p>
            {errors[s.feedUrl] && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors[s.feedUrl]}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void follow(s)}
            disabled={busy.has(s.feedUrl)}
            aria-label={`Follow ${s.title}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-surface-2 disabled:opacity-50"
          >
            {busy.has(s.feedUrl) ? (
              <RefreshCw className="size-4 animate-spin" aria-hidden />
            ) : (
              <Plus className="size-4" aria-hidden />
            )}{' '}
            Follow
          </button>
        </li>
      ))}
    </ul>
  )
}
