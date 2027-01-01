import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useSettings } from '../../../features/reader/settings.ts'
import { PageSettings } from '../../../features/reader/SettingsPanel.tsx'
import { ThemePicker } from '../../../features/reader/ThemePicker.tsx'
import { toGoodreadsCsv } from '../../import/goodreads.ts'
import { useLibrary } from '../../library/LibraryContext.tsx'
import { setTmdbKey, useTmdbKey } from '../../settings/tmdbKey.ts'
import { TMDB_NOTICE, tmdb } from '../../sources/tmdb.ts'
import { FieldSettings } from './FieldSettings.tsx'
import { LibraryFolder } from './LibraryFolder.tsx'
import { SyncSettings } from './SyncSettings.tsx'
import { VoiceSettings } from './VoiceSettings.tsx'

type Check = { state: 'idle' | 'checking' | 'saved' } | { state: 'error'; message: string }

export function SettingsPage() {
  const [settings, updateSettings] = useSettings()
  const saved = useTmdbKey()
  const [draft, setDraft] = useState('')
  const [check, setCheck] = useState<Check>({ state: 'idle' })

  const library = useLibrary()
  const exportCsv = () => {
    const csv = toGoodreadsCsv(library.allItems(), (i) => library.creditsOf(i))
    // The mark at the start tells Excel the file is UTF-8.
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `urdr-library-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const key = draft.trim()
    if (!key) return
    setCheck({ state: 'checking' })
    try {
      if (await tmdb.checkKey(key)) {
        setTmdbKey(key)
        setDraft('')
        setCheck({ state: 'saved' })
      } else setCheck({ state: 'error', message: 'TMDB didn’t accept that key.' })
    } catch (err) {
      setCheck({
        state: 'error',
        message: `Couldn’t reach TMDB to check it: ${err instanceof Error ? err.message : err}`,
      })
    }
  }

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <section className="mt-6">
        <h2 className="mb-3 font-medium">Appearance</h2>
        <ThemePicker settings={settings} update={updateSettings} />
      </section>

      <section className="mt-10 text-sm">
        <h2 className="mb-1 text-base font-medium">Reading books</h2>
        <p className="mb-4 text-[var(--muted)]">
          How Focus shows a book, on this device. The font and text size are beside the Focus
          button.
        </p>
        <PageSettings settings={settings} update={updateSettings} canSpread />
      </section>

      <VoiceSettings />

      <LibraryFolder />
      <SyncSettings />

      <section className="mt-10">
        <h2 className="font-medium">TMDB key for film search</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          TMDB gives free keys for personal, non-commercial use. Create an account, then copy the
          API key or the read access token from{' '}
          <a
            href="https://www.themoviedb.org/settings/api"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            themoviedb.org/settings/api
          </a>
          . The key stays in this browser only; it isn’t saved with your library.
        </p>

        {saved ? (
          <div className="mt-3 flex items-center gap-3 text-sm">
            <span>A key is saved on this device.</span>
            <button
              type="button"
              className="underline"
              onClick={() => {
                setTmdbKey(null)
                setCheck({ state: 'idle' })
              }}
            >
              Remove it
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="mt-3 flex gap-2">
            <label htmlFor="tmdb-key" className="sr-only">
              TMDB key
            </label>
            <input
              id="tmdb-key"
              type="password"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="API key or read access token"
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={check.state === 'checking' || draft.trim() === ''}
              className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-60"
            >
              {check.state === 'checking' ? 'Checking…' : 'Save'}
            </button>
          </form>
        )}
        <p className="mt-2 text-sm" aria-live="polite">
          {check.state === 'saved' && 'Saved. Film search is ready.'}
          {check.state === 'error' && check.message}
        </p>
        <p className="mt-4 text-xs text-[var(--muted)]">{TMDB_NOTICE}</p>
      </section>

      <FieldSettings />

      <section className="mt-10 text-sm">
        <h2 className="text-base font-medium">Import and export</h2>
        <p className="mt-1">
          <Link to="/import" className="underline">
            Import from Goodreads or a CSV file
          </Link>
        </p>
        <p className="mt-3">
          <button type="button" className="underline" onClick={exportCsv}>
            Export your books as CSV
          </button>
          <span className="block text-[var(--muted)]">
            In Goodreads’ columns, which Goodreads, StoryGraph and spreadsheets can read. Quotes and
            category groups aren’t included.
          </span>
        </p>
      </section>
    </div>
  )
}
