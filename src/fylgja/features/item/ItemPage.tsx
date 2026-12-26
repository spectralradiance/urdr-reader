import { ArrowLeft, ExternalLink, FolderPlus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { AlbumLinks } from '../../../features/music/AlbumLinks.tsx'
import { useEditions } from '../../library/editions.ts'
import { shortTitle } from '../../../lib/format.ts'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { useTabTitle } from '../../../ui/tabs.ts'
import { CREATOR_ROLE, type ItemPatch, type Library } from '../../library/library.ts'
import { useFields, useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { OWNERSHIPS, ROLES, type ExternalIds, type Item, type Role } from '../../model/types.ts'
import { CategoryPicker } from '../categories/CategoryPicker.tsx'
import { RatingInput, StatusPicker, fieldClass } from '../../ui/controls.tsx'
import { OWNERSHIP_LABEL, ROLE_LABEL, TYPE_LABEL } from '../../ui/labels.ts'
import { categoryUrl } from '../categories/categoryUrl.ts'
import { BookFlag } from '../../ui/BookFlag.tsx'
import { ItemCover } from '../../ui/ItemCover.tsx'
import { ProgressEditor } from '../../ui/ProgressEditor.tsx'
import { ReadButton } from '../../ui/ReadButton.tsx'
import { ReadsEditor } from './ReadsEditor.tsx'
import { QuotesEditor } from './QuotesEditor.tsx'

/** Where each source shows this item. */
export function sourceLinks(ids: ExternalIds): { label: string; url: string }[] {
  const links: { label: string; url: string }[] = []
  if (ids.openLibrary)
    links.push({ label: 'Open Library', url: `https://openlibrary.org/works/${ids.openLibrary}` })
  if (ids.musicBrainz)
    links.push({
      label: 'MusicBrainz',
      url: `https://musicbrainz.org/release-group/${ids.musicBrainz}`,
    })
  if (ids.tmdb) links.push({ label: 'TMDB', url: `https://www.themoviedb.org/${ids.tmdb}` })
  return links
}

/** A link's site, such as "powells.com". */
function linkLabel(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function ItemPage() {
  const { id = '' } = useParams()
  const library = useLibrary()
  useLibraryVersion()
  const item = library.getItem(id)
  useTabTitle(item?.title)

  if (!item)
    return (
      <p className="text-[var(--muted)]">
        That item isn’t in your library.{' '}
        <Link to="/library" className="underline">
          Back to the library
        </Link>
      </p>
    )
  // Keyed by item, so drafts reset when moving to another item.
  return <ItemView key={item.id} item={item} />
}

function ItemView({ item }: { item: Item }) {
  const library = useLibrary()
  const navigate = useNavigate()
  const [filing, setFiling] = useState(false)
  // Where the user came from, so going back keeps the category they were looking at.
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/library'
  const fields = useFields()
  const [error, setError] = useState<string | null>(null)
  const credits = library.creditsOf(item)
  const free = useEditions().freeFor.get(item.id)

  const update = (patch: ItemPatch) =>
    library.update(item.id, patch).then(
      () => setError(null),
      (e: unknown) => setError(message(e)),
    )

  return (
    <article>
      <Link
        to={from}
        className="mb-4 inline-flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--fg)]"
      >
        <ArrowLeft aria-hidden size={16} />
        {from.startsWith('/library') ? 'Your books' : 'Back'}
      </Link>

      <header className="flex gap-4">
        <ItemCover
          item={{ ...item, readerId: item.externalIds.urdr }}
          size={item.type === 'album' ? 'h-32 w-32 sm:h-40 sm:w-40' : 'h-42 w-28 sm:h-60 sm:w-40'}
          byline=""
        />
        <div className="min-w-0">
          <div className="flex items-start gap-3">
            <h1 className="text-xl font-semibold">{item.title}</h1>
            <BookFlag id={item.id} title={item.title} best={item.best} />
          </div>
          <p className="text-[var(--muted)]">
            {[TYPE_LABEL[item.type], item.year, item.pages && `${item.pages} pages`]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {item.series && (
            <p className="text-sm text-[var(--muted)]">
              {item.series.number ? `Book ${item.series.number} of ` : 'Part of '}
              <Link
                to={`/library?${new URLSearchParams({ q: item.series.name })}`}
                className="underline"
              >
                {item.series.name}
              </Link>
            </p>
          )}
          {credits.length > 0 && (
            <p className="mt-1 text-sm">
              {credits.map(({ person, role }, i) => (
                <span key={`${person.id}-${role}`}>
                  {i > 0 && ', '}
                  <Link to={`/person/${person.id}`} className="underline">
                    {person.name}
                  </Link>
                  <span className="text-[var(--muted)]"> ({ROLE_LABEL[role].toLowerCase()})</span>
                </span>
              ))}
            </p>
          )}
          <p className="mt-2 flex flex-wrap gap-3 text-xs">
            {[
              ...(item.link ? [{ label: linkLabel(item.link), url: item.link }] : []),
              ...sourceLinks(item.externalIds).filter((l) => l.url !== item.link),
            ].map((l) => (
              <a
                key={l.url}
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[var(--muted)] underline"
              >
                {l.label}
                <ExternalLink aria-hidden size={12} />
              </a>
            ))}
            {item.type === 'book' && credits[0] && (
              <Link
                to={`/search?${new URLSearchParams({ q: credits[0].person.name })}`}
                className="text-[var(--muted)] underline"
              >
                More by {credits[0].person.name}
              </Link>
            )}
          </p>
          {item.externalIds.urdr && (
            <p className="mt-3">
              <ReadButton
                readerId={item.externalIds.urdr}
                begun={item.status === 'in-progress' || Boolean(item.progress)}
              />
            </p>
          )}
          {free && !item.externalIds.urdr && (
            <p className="mt-3 text-sm">
              Free to read here:{' '}
              <Link to={`/book/${free.id}`} className="underline">
                {shortTitle(free.title)}
              </Link>
            </p>
          )}
          {item.type === 'album' && (
            <div className="mt-3 space-y-2">
              <AlbumLinks
                artist={credits[0]?.person.name}
                album={item.title}
                bandcamp={item.externalIds.bandcamp ? item.link : undefined}
              />
              {inDesktopApp() && (
                <Link
                  to={`/music?${new URLSearchParams({ album: `item:${item.id}` })}`}
                  className="text-sm underline"
                >
                  Open in Music
                </Link>
              )}
            </div>
          )}
        </div>
      </header>

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-[var(--border)] p-3 text-sm">
          {error}
        </p>
      )}

      <dl className="mt-6 space-y-5">
        <div>
          <dt className="mb-1.5 text-sm font-medium">Status</dt>
          <dd>
            <StatusPicker
              type={item.type}
              value={item.status}
              onChange={(status) => void update({ status })}
            />
          </dd>
        </div>
        {item.type === 'book' && (item.status === 'in-progress' || item.status === 'stopped') && (
          <div>
            <dt className="mb-1.5 text-sm font-medium">Progress</dt>
            <dd className="max-w-md">
              <ProgressEditor item={item} />
            </dd>
          </div>
        )}
        {item.type === 'book' && (
          <div>
            <dt className="mb-1.5 text-sm font-medium">Dates read</dt>
            <dd>
              <ReadsEditor
                key={JSON.stringify(item.reads)}
                item={item}
                onChange={(reads) => void update({ reads })}
              />
            </dd>
          </div>
        )}
        <div>
          <dt className="mb-1.5 text-sm font-medium">
            <label htmlFor="ownership">Ownership</label>
          </dt>
          <dd>
            <select
              id="ownership"
              value={item.ownership ?? ''}
              onChange={(e) =>
                void update({ ownership: OWNERSHIPS.find((o) => o === e.target.value) ?? null })
              }
              className={fieldClass}
            >
              <option value="">Not set</option>
              {OWNERSHIPS.map((o) => (
                <option key={o} value={o}>
                  {OWNERSHIP_LABEL[o]}
                </option>
              ))}
            </select>
          </dd>
        </div>
        <div>
          <dt className="mb-1.5 text-sm font-medium">Categories</dt>
          <dd className="space-y-2">
            {[
              { id: undefined, name: '', values: item.tags },
              ...fields.map((f) => ({ id: f.id, name: f.name, values: item.fields?.[f.id] ?? [] })),
            ]
              .filter((g) => g.values.length > 0)
              .map((g) => (
                <p key={g.id ?? ''} className="flex flex-wrap items-center gap-1.5 text-sm">
                  {g.name && <span className="mr-1 text-xs text-[var(--muted)]">{g.name}</span>}
                  {g.values.map((v) => (
                    <Link
                      key={v}
                      to={categoryUrl({ fieldId: g.id, name: v })}
                      className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 hover:underline"
                    >
                      {v}
                    </Link>
                  ))}
                </p>
              ))}
            <button
              type="button"
              onClick={() => setFiling(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm hover:border-[var(--accent)]"
            >
              <FolderPlus aria-hidden size={16} />
              Choose categories
            </button>
            {filing && <CategoryPicker ids={[item.id]} onClose={() => setFiling(false)} />}
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-sm font-medium">Rating</dt>
          <dd>
            <RatingInput value={item.rating} onChange={(rating) => void update({ rating })} />
          </dd>
        </div>
        <div>
          <dt className="mb-1.5 text-sm font-medium">
            <label htmlFor="review">Review</label>
          </dt>
          <dd>
            <TextField item={item} field="review" onError={setError} />
          </dd>
        </div>
        <div>
          <dt className="mb-1.5 text-sm font-medium">
            <label htmlFor="notes">Notes for yourself</label>
          </dt>
          <dd>
            <TextField item={item} field="notes" onError={setError} />
          </dd>
        </div>
      </dl>

      <QuotesEditor item={item} />

      <DetailsEditor item={item} onSaved={() => setError(null)} />

      <DeleteButton
        onDelete={async () => {
          try {
            await library.remove(item.id)
            void navigate(from, { replace: true })
          } catch (e) {
            setError(message(e))
          }
        }}
      />
    </article>
  )
}

/** The long texts an item has: what the user made of it, and notes for themselves. */
type TextKey = 'review' | 'notes'
const PLACEHOLDER: Record<TextKey, string> = {
  review: 'What did you think of it?',
  notes: 'Where you heard about it, what to look up…',
}

/** Saves the text unless it's unchanged or the item is gone; null when there's nothing to do. */
function saveText(library: Library, id: string, field: TextKey, text: string) {
  const current = library.getItem(id)
  if (!current || text === (current[field] ?? '')) return null
  return library.update(id, { [field]: text })
}

/** Saves itself a moment after typing stops, on leaving the field, and on leaving the page. */
function TextField({
  item,
  field,
  onError,
}: {
  item: Item
  field: TextKey
  onError: (e: string | null) => void
}) {
  const library = useLibrary()
  const itemId = item.id
  const [draft, setDraft] = useState(item[field] ?? '')
  const [state, setState] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle')
  /** Typed text not yet sent to the library, and the timer that will send it. */
  const pending = useRef<{ text: string; timer: ReturnType<typeof setTimeout> } | null>(null)

  const commit = (text: string) => {
    if (pending.current) clearTimeout(pending.current.timer)
    pending.current = null
    const saving = saveText(library, itemId, field, text)
    if (!saving) {
      setState((s) => (s === 'dirty' ? 'saved' : s))
      return
    }
    setState('saving')
    saving.then(
      () => {
        setState(pending.current ? 'dirty' : 'saved')
        onError(null)
      },
      (e: unknown) => {
        setState('dirty')
        onError(message(e))
      },
    )
  }

  useEffect(
    () => () => {
      const unsaved = pending.current
      if (unsaved) {
        clearTimeout(unsaved.timer)
        void saveText(library, itemId, field, unsaved.text)?.catch(() => {})
      }
    },
    [library, itemId, field],
  )

  return (
    <div>
      <textarea
        id={field}
        rows={4}
        value={draft}
        onChange={(e) => {
          const text = e.target.value
          setDraft(text)
          setState('dirty')
          if (pending.current) clearTimeout(pending.current.timer)
          pending.current = { text, timer: setTimeout(() => commit(text), 800) }
        }}
        onBlur={() => commit(draft)}
        className={`${fieldClass} w-full`}
        placeholder={PLACEHOLDER[field]}
      />
      <p className="mt-1 h-4 text-xs text-[var(--muted)]" aria-live="polite">
        {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : ''}
      </p>
    </div>
  )
}

/** Title, people, year, link and cover, for fixing what the source got wrong. */
function DetailsEditor({ item, onSaved }: { item: Item; onSaved: () => void }) {
  const library = useLibrary()
  const [title, setTitle] = useState(item.title)
  const [year, setYear] = useState(item.year?.toString() ?? '')
  const [coverUrl, setCoverUrl] = useState(item.coverUrl ?? '')
  const [link, setLink] = useState(item.link ?? '')
  const [pages, setPages] = useState(item.pages?.toString() ?? '')
  const [series, setSeries] = useState(item.series?.name ?? '')
  const [number, setNumber] = useState(item.series?.number ?? '')
  const [credits, setCredits] = useState(() =>
    library.creditsOf(item).map(({ person, role }) => ({ name: person.name, role })),
  )
  const setCredit = (i: number, patch: { name?: string; role?: Role }) =>
    setCredits((all) => all.map((c, n) => (n === i ? { ...c, ...patch } : c)))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const sourced = Object.keys(item.externalIds).length > 0

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const y = year.trim() === '' ? null : Number(year)
    if (y !== null && !Number.isInteger(y)) {
      setError('The year must be a whole number.')
      return
    }
    try {
      await library.update(item.id, {
        title,
        year: y,
        coverUrl: coverUrl.trim() || null,
        link: link.trim() || null,
        credits,
        pages: pages.trim() === '' ? null : Number(pages),
        series: series.trim() ? { name: series, number } : null,
      })
      setError(null)
      setSaved(true)
      onSaved()
    } catch (err) {
      setError(message(err))
      setSaved(false)
    }
  }

  return (
    <details className="mt-8 rounded-md border border-[var(--border)] p-3">
      <summary className="cursor-pointer text-sm font-medium">Edit details</summary>
      <form onSubmit={(e) => void submit(e)} className="mt-3 grid gap-3 text-sm">
        <label className="grid gap-1">
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={fieldClass} />
        </label>
        <fieldset className="grid gap-1.5">
          <legend className="mb-1">People</legend>
          {credits.map((c, i) => (
            <div key={i} className="flex gap-2">
              <input
                aria-label={`Name ${i + 1}`}
                value={c.name}
                onChange={(e) => setCredit(i, { name: e.target.value })}
                className={`${fieldClass} min-w-0 flex-1`}
              />
              <select
                aria-label={`Role ${i + 1}`}
                value={c.role}
                onChange={(e) => setCredit(i, { role: e.target.value as Role })}
                className={fieldClass}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <div className="flex gap-4 text-xs text-[var(--muted)]">
            <button
              type="button"
              className="underline"
              onClick={() => setCredits([...credits, { name: '', role: CREATOR_ROLE[item.type] }])}
            >
              Add a person
            </button>
            {credits.length > 0 && <span>Clear a name to take that person off.</span>}
          </div>
        </fieldset>
        <label className="grid gap-1">
          Year
          <input
            value={year}
            inputMode="numeric"
            onChange={(e) => setYear(e.target.value)}
            className={`${fieldClass} w-28`}
          />
        </label>
        {item.type === 'book' && (
          <>
            <label className="grid gap-1">
              Pages
              <input
                value={pages}
                inputMode="numeric"
                onChange={(e) => setPages(e.target.value)}
                className={`${fieldClass} w-28`}
              />
            </label>
            <div className="flex gap-3">
              <label className="grid flex-1 gap-1">
                Series
                <input
                  value={series}
                  onChange={(e) => setSeries(e.target.value)}
                  className={fieldClass}
                />
              </label>
              <label className="grid gap-1">
                Number in it
                <input
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className={`${fieldClass} w-28`}
                />
              </label>
            </div>
          </>
        )}
        <label className="grid gap-1">
          Link
          <input
            value={link}
            type="url"
            onChange={(e) => setLink(e.target.value)}
            className={fieldClass}
            placeholder="https://…"
          />
        </label>
        <label className="grid gap-1">
          Cover image address
          <input
            value={coverUrl}
            type="url"
            onChange={(e) => setCoverUrl(e.target.value)}
            className={fieldClass}
            placeholder="https://…"
          />
        </label>
        {sourced && (
          <p className="text-xs text-[var(--muted)]">
            {item.editedFields.length > 0
              ? `You’ve changed: ${item.editedFields.join(', ')}. `
              : ''}
            Fields you change here are kept if the details are refreshed from the source.
          </p>
        )}
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="rounded-md bg-[var(--accent)] px-4 py-1.5 font-medium text-[var(--accent-fg)]"
          >
            Save details
          </button>
          <span aria-live="polite">{error ?? (saved ? 'Saved' : '')}</span>
        </div>
      </form>
    </details>
  )
}

function DeleteButton({ onDelete }: { onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div className="mt-8 flex items-center gap-3 text-sm">
      {confirming ? (
        <>
          <span>Remove this from your library?</span>
          <button
            type="button"
            onClick={() => void onDelete()}
            className="rounded-md bg-red-700 px-3 py-1.5 font-medium text-white"
          >
            Remove
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="underline">
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex items-center gap-1.5 text-[var(--muted)] hover:text-[var(--fg)]"
        >
          <Trash2 aria-hidden size={16} />
          Remove from library
        </button>
      )}
    </div>
  )
}
