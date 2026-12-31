import { useState } from 'react'
import { useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { ArticleGoal, ArticleSource } from '../../model/types.ts'
import { Cover } from '../../ui/Cover.tsx'
import { Dialog, DoneButton } from '../../ui/Dialog.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const button =
  'rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50'

/** A new article's topic, or changes to one. */
export function ArticleDialog({
  article,
  onClose,
  onSaved,
}: {
  article?: ArticleGoal
  onClose: () => void
  onSaved?: (id: string) => void
}) {
  const library = useLibrary()
  const [title, setTitle] = useState(article?.title ?? '')
  const [about, setAbout] = useState(article?.about ?? '')
  const [error, setError] = useState<string | null>(null)
  return (
    <Dialog title={article ? 'Edit article' : 'New article'} onClose={onClose}>
      <form
        className="space-y-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          library.saveArticle(article?.id ?? null, { title, about }).then(
            (id) => {
              onSaved?.(id)
              onClose()
            },
            (err: unknown) => setError(message(err)),
          )
        }}
      >
        <label className="block">
          Topic
          <input
            ref={focusOnMount}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={`${fieldClass} mt-1 w-full`}
          />
        </label>
        <label className="block">
          What it’s to cover (optional)
          <textarea
            rows={6}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            className={`${fieldClass} mt-1 w-full`}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className={button}>
          {article ? 'Save' : 'Add article'}
        </button>
      </form>
    </Dialog>
  )
}

/** Books from the library, ticked on and off, or anything else by its title. Saves at once. */
export function ResourceDialog({
  article,
  onClose,
}: {
  article: ArticleGoal
  onClose: () => void
}) {
  const library = useLibrary()
  useLibraryVersion()
  const [find, setFind] = useState('')
  const [title, setTitle] = useState('')
  const [by, setBy] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState<string | null>(null)
  const rows = library.query({ text: find, sort: 'title' })
  const has = (id: string) => article.sources.some((s) => s.itemId === id)
  const save = (sources: ArticleSource[]) =>
    library.saveArticle(article.id, { sources }).then(
      () => {
        setError(null)
        return true
      },
      (e: unknown) => {
        setError(message(e))
        return false
      },
    )

  return (
    <Dialog title={`Resources for “${article.title}”`} onClose={onClose}>
      <input
        ref={focusOnMount}
        type="search"
        aria-label="Find in your library"
        placeholder="Find in your library by title or author"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        className={`${fieldClass} w-full`}
      />
      <ul className="mt-3 min-h-40 flex-1 overflow-y-auto">
        {rows.map((row) => (
          <li key={row.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-md px-1.5 py-1.5 hover:bg-[var(--surface-2)]">
              <input
                type="checkbox"
                checked={has(row.id)}
                onChange={(e) =>
                  void save(
                    e.target.checked
                      ? [
                          ...article.sources,
                          {
                            id: '',
                            title: row.title,
                            by: row.people.join(', ') || undefined,
                            itemId: row.id,
                          },
                        ]
                      : article.sources.filter((s) => s.itemId !== row.id),
                  )
                }
              />
              <Cover url={row.coverUrl} title={row.title} type={row.type} size="h-12 w-8" />
              <span className="min-w-0 flex-1 text-sm">
                {row.title}
                <span className="block truncate text-xs text-[var(--muted)]">
                  {row.people.join(', ')}
                </span>
              </span>
            </label>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="p-2 text-sm text-[var(--muted)]">Nothing in your library matches.</li>
        )}
      </ul>
      <form
        className="mt-3 border-t border-[var(--border)] pt-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          void save([...article.sources, { id: '', title, by, link }]).then((saved) => {
            if (!saved) return
            setTitle('')
            setBy('')
            setLink('')
          })
        }}
      >
        <p className="mb-2 font-medium">Something else</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            aria-label="Title"
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={fieldClass}
          />
          <input
            aria-label="By"
            placeholder="By (optional)"
            value={by}
            onChange={(e) => setBy(e.target.value)}
            className={fieldClass}
          />
          <input
            aria-label="Link"
            placeholder="Link (optional)"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className={`${fieldClass} sm:col-span-2`}
          />
        </div>
        {error && (
          <p role="alert" className="mt-2">
            {error}
          </p>
        )}
        <div className="mt-3 flex items-center justify-between">
          <button type="submit" disabled={!title.trim()} className={button}>
            Add
          </button>
          <DoneButton />
        </div>
      </form>
    </Dialog>
  )
}
