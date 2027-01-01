import { useState } from 'react'
import { useLibrary } from '../../library/LibraryContext.tsx'
import type { FieldDef, Reading } from '../../model/types.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { fieldClass, focusOnMount } from '../../ui/controls.tsx'

const KINDS = ['Article', 'Essay', 'Film', 'Interview', 'Podcast', 'Poem', 'Video', 'Website']

/** A new essay, poem or talk, or changes to one, and what it's filed under in one group. */
export function ReadingDialog({
  group,
  topic,
  reading,
  start,
  saveCopy,
  onSaved,
  onClose,
}: {
  /** Left out when there are no groups. */
  group?: FieldDef
  /** Ticked to start with, for a new one. */
  topic?: string | null
  reading?: Reading
  /** What a new one begins with. */
  start?: Pick<Reading, 'title' | 'by' | 'kind' | 'link'>
  /** Makes the copy that goes with a new one, and gives its file's name. */
  saveCopy?: () => Promise<string>
  onSaved?: (id: string, reading: Pick<Reading, 'title' | 'by'>) => Promise<unknown>
  onClose: () => void
}) {
  const library = useLibrary()
  const [title, setTitle] = useState((reading ?? start)?.title ?? '')
  const [by, setBy] = useState((reading ?? start)?.by ?? '')
  const [kind, setKind] = useState((reading ?? start)?.kind ?? '')
  const [link, setLink] = useState((reading ?? start)?.link ?? '')
  const [about, setAbout] = useState(reading?.about ?? '')
  const [topics, setTopics] = useState(
    (group && reading?.fields?.[group.id]) ?? (topic ? [topic] : []),
  )
  // What was ticked to start with comes first, to be found among many.
  const [options] = useState(() => [
    ...topics,
    ...(group?.options ?? []).filter((o) => !topics.includes(o)),
  ])
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const attempt = (work: Promise<unknown>) =>
    void work.then(onClose, (e: unknown) => {
      setSaving(false)
      setError(e instanceof Error ? e.message : String(e))
    })
  const save = async () => {
    const fields = group ? { ...reading?.fields, [group.id]: topics } : reading?.fields
    const file = await saveCopy?.()
    const id = await library.saveReading(reading?.id ?? null, {
      title,
      by,
      kind,
      link,
      about,
      fields,
      ...(file && { file }),
    })
    await onSaved?.(id, { title, by })
  }
  const text = (label: string, value: string, change: (v: string) => void, list?: string) => (
    <label className="block">
      {label}
      <input
        ref={label === 'Title' ? focusOnMount : undefined}
        value={value}
        list={list}
        onChange={(e) => change(e.target.value)}
        className={`${fieldClass} mt-1 w-full`}
      />
    </label>
  )
  return (
    <Dialog title={reading ? 'Edit' : 'Something new to read'} onClose={onClose}>
      <form
        className="min-h-0 space-y-3 overflow-y-auto text-sm"
        onSubmit={(e) => {
          e.preventDefault()
          if (!title.trim()) return setError('It needs a title.')
          setSaving(true)
          attempt(save())
        }}
      >
        {text('Title', title, setTitle)}
        <div className="grid gap-3 sm:grid-cols-2">
          {text('By (optional)', by, setBy)}
          {text('Kind (optional)', kind, setKind, 'reading-kinds')}
        </div>
        <datalist id="reading-kinds">
          {KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </datalist>
        {text('Link (optional)', link, setLink)}
        <label className="block">
          The idea, in short (optional)
          <textarea
            rows={4}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            className={`${fieldClass} mt-1 w-full`}
          />
        </label>
        {group && (
          <fieldset>
            <legend>{group.name} (optional)</legend>
            <div className="mt-1 max-h-48 overflow-y-auto rounded-md border border-[var(--border)] p-2">
              {options.map((o) => (
                <label key={o} className="flex cursor-pointer items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    checked={topics.includes(o)}
                    onChange={(e) =>
                      setTopics(e.target.checked ? [...topics, o] : topics.filter((t) => t !== o))
                    }
                  />
                  {o}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)]"
          >
            {saving && saveCopy ? 'Saving the copy…' : reading ? 'Save' : 'Add'}
          </button>
          {reading &&
            (removing ? (
              <span>
                Remove it from your library?{' '}
                <button
                  type="button"
                  className="underline"
                  onClick={() => attempt(library.removeReading(reading.id))}
                >
                  Remove
                </button>{' '}
                <button type="button" className="underline" onClick={() => setRemoving(false)}>
                  Keep
                </button>
              </span>
            ) : (
              <button type="button" className="underline" onClick={() => setRemoving(true)}>
                Remove
              </button>
            ))}
        </div>
      </form>
    </Dialog>
  )
}
