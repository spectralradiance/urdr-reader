import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useLibrary } from '../../library/LibraryContext.tsx'
import { MEDIA_TYPES, type MediaType } from '../../model/types.ts'
import { fieldClass } from '../../ui/controls.tsx'
import { CREATORS_LABEL, TYPE_LABEL } from '../../ui/labels.ts'

/** For anything the sources don't have: a self-published book, a bootleg, a home movie. */
export function AddPage() {
  const library = useLibrary()
  const navigate = useNavigate()
  const [type, setType] = useState<MediaType>('book')
  const [title, setTitle] = useState('')
  const [year, setYear] = useState('')
  const [people, setPeople] = useState('')
  const [coverUrl, setCoverUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const y = year.trim() === '' ? undefined : Number(year)
    if (y !== undefined && !Number.isInteger(y)) {
      setError('The year must be a whole number.')
      return
    }
    setBusy(true)
    try {
      const id = await library.addManual({
        type,
        title,
        year: y,
        people: people.split(','),
        coverUrl,
      })
      void navigate(`/item/${id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <div className="max-w-xl">
      <h1 className="text-lg font-semibold">Add by hand</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        For anything search can’t find.{' '}
        <Link to="/search" className="underline">
          Search first
        </Link>{' '}
        if you can: saved results come with covers and can be refreshed later.
      </p>

      <form onSubmit={(e) => void submit(e)} className="mt-5 grid gap-4 text-sm">
        <fieldset>
          <legend className="mb-1.5">Kind</legend>
          <div className="flex gap-1">
            {MEDIA_TYPES.map((t) => (
              <label
                key={t}
                className={`cursor-pointer rounded-md border px-3 py-1 ${
                  t === type
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border)] text-[var(--muted)]'
                }`}
              >
                <input
                  type="radio"
                  name="type"
                  value={t}
                  checked={t === type}
                  onChange={() => setType(t)}
                  className="sr-only"
                />
                {TYPE_LABEL[t]}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-1">
          Title
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="grid gap-1">
          {CREATORS_LABEL[type]}
          <input
            value={people}
            onChange={(e) => setPeople(e.target.value)}
            className={fieldClass}
            placeholder="Separate names with commas"
          />
        </label>
        <label className="grid gap-1">
          Year
          <input
            value={year}
            inputMode="numeric"
            onChange={(e) => setYear(e.target.value)}
            className={`${fieldClass} w-28`}
          />
        </label>
        <label className="grid gap-1">
          Cover image address (optional)
          <input
            type="url"
            value={coverUrl}
            onChange={(e) => setCoverUrl(e.target.value)}
            className={fieldClass}
            placeholder="https://…"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-60"
          >
            Add to library
          </button>
        </div>
      </form>
    </div>
  )
}
