import { ArrowLeft, ExternalLink, ListPlus, Pencil } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useTabTitle } from '../../../ui/tabs.ts'
import { useFields, useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import type { Reading } from '../../model/types.ts'
import { FieldChips } from '../../ui/FieldPicker.tsx'
import { SavedCopy } from '../../ui/SavedCopy.tsx'
import { ReadingDialog } from '../topics/ReadingDialog.tsx'
import { readingGroup } from '../topics/topics.ts'
import { AddToList } from './AddToList.tsx'
import { webAddress } from './lists.ts'

const BUTTON =
  'inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm hover:border-[var(--accent)]'

/** An essay, poem or talk: what's known of it, the ways to read it, and the lists it's on. */
export function ReadingPage() {
  const { id } = useParams()
  const library = useLibrary()
  useLibraryVersion()
  const reading = library.readings().find((r) => r.id === id)
  useTabTitle(reading?.title)
  if (!reading)
    return (
      <p className="text-[var(--muted)]">
        That isn’t in your library.{' '}
        <Link to="/lists" className="underline">
          Reading lists
        </Link>
      </p>
    )
  // Keyed, so nothing half done carries over to another reading.
  return <ReadingView key={reading.id} reading={reading} />
}

function ReadingView({ reading }: { reading: Reading }) {
  const { title, by, kind, about, file } = reading
  const library = useLibrary()
  const fields = useFields()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'list' | 'edit' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const on = library.lists().flatMap((list) =>
    list.entries
      .filter((e) => e.readingId === reading.id)
      .map((entry) => ({
        list,
        entry,
        section: list.sections.find((s) => s.id === entry.section)?.name,
      })),
  )
  const from = (useLocation().state as { from?: string } | null)?.from
  const web = webAddress(reading.link)
  const close = () => setDialog(null)
  return (
    <article>
      <Link
        to={from ?? (on[0] ? `/lists?list=${on[0].list.id}` : '/lists')}
        // Back in the history, rather than on to the same page again, returns to the same place on it.
        onClick={(e) => {
          if (!from || e.ctrlKey || e.metaKey || e.shiftKey) return
          e.preventDefault()
          void navigate(-1)
        }}
        className="mb-4 inline-flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--fg)]"
      >
        <ArrowLeft aria-hidden size={16} />
        Back
      </Link>
      <h1 className="text-xl font-semibold">{title}</h1>
      {(by || kind) && (
        <p className="mt-1 text-[var(--muted)]">{[by, kind].filter(Boolean).join(' · ')}</p>
      )}
      <p className="mt-3 flex flex-wrap gap-1.5 empty:hidden">
        <FieldChips fields={fields} values={reading.fields} />
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <SavedCopy
          file={file}
          onError={setError}
          className="inline-flex items-center rounded-md bg-[var(--accent)] px-4 py-1.5 text-sm font-medium text-[var(--accent-fg)]"
        />
        {web && (
          <a href={web} target="_blank" rel="noreferrer" className={BUTTON}>
            <ExternalLink aria-hidden size={14} />
            Original website
            <span className="text-[var(--muted)]">
              {new URL(web).hostname.replace(/^www\./, '')}
            </span>
          </a>
        )}
        <button type="button" className={BUTTON} onClick={() => setDialog('list')}>
          <ListPlus aria-hidden size={14} />
          Add to a list
        </button>
        <button type="button" className={BUTTON} onClick={() => setDialog('edit')}>
          <Pencil aria-hidden size={14} />
          Edit
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm">
          {error}
        </p>
      )}
      {about && <p className="mt-6 max-w-prose whitespace-pre-wrap">{about}</p>}
      {on.length > 0 && (
        <section className="mt-6 text-sm" aria-labelledby="on-lists">
          <h2 id="on-lists" className="font-semibold">
            On your reading lists
          </h2>
          <ul className="mt-1 divide-y divide-[var(--border)]">
            {on.map(({ list, entry, section }) => (
              <li key={entry.id} className="py-2">
                <Link to={`/lists?list=${list.id}`} className="underline">
                  {list.title}
                </Link>
                {section && <span className="text-[var(--muted)]"> · {section}</span>}
                {entry.note && <p className="mt-0.5 whitespace-pre-wrap">{entry.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {dialog === 'list' && (
        <AddToList entry={{ title, by, readingId: reading.id }} onClose={close} />
      )}
      {dialog === 'edit' && (
        <ReadingDialog
          group={fields.find((f) => reading.fields?.[f.id]?.length) ?? readingGroup(library)}
          reading={reading}
          onClose={close}
        />
      )}
    </article>
  )
}
