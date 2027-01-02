import { ArrowLeft, Check, ExternalLink, FolderPlus, ListPlus, Pencil, Trash2 } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { updateLocalBook } from '../../../books/local.ts'
import {
  BookSource,
  Contents,
  OtherEditions,
  useReadable,
} from '../../../features/discover/BookParts.tsx'
import { AlbumLinks } from '../../../features/music/AlbumLinks.tsx'
import { PlayOnBandcamp } from '../../../features/music/PlayOnBandcamp.tsx'
import { useEditions } from '../../library/editions.ts'
import { shortTitle } from '../../../lib/format.ts'
import { hasComputer } from '../../storage/computer.ts'
import { useTabTitle } from '../../../ui/tabs.ts'
import { CREATOR_ROLE, type ItemPatch, type Library } from '../../library/library.ts'
import { useFields, useLibrary, useLibraryVersion } from '../../library/LibraryContext.tsx'
import { OWNERSHIPS, ROLES, type ExternalIds, type Item, type Role } from '../../model/types.ts'
import { CategoryPicker } from '../categories/CategoryPicker.tsx'
import { AddToList } from '../lists/AddToList.tsx'
import { RatingInput, StatusPicker, fieldClass } from '../../ui/controls.tsx'
import { OWNERSHIP_LABEL, ROLE_LABEL, TYPE_LABEL } from '../../ui/labels.ts'
import { categoryUrl } from '../categories/categoryUrl.ts'
import { BookFlag } from '../../ui/BookFlag.tsx'
import { CopyBadges } from '../../ui/CopyBadges.tsx'
import { ItemCover } from '../../ui/ItemCover.tsx'
import { ProgressBar, ProgressEditor } from '../../ui/ProgressEditor.tsx'
import { ReadButton } from '../../ui/ReadButton.tsx'
import { ReadsEditor, readInWords } from './ReadsEditor.tsx'
import { QuotesEditor } from './QuotesEditor.tsx'

/** Large, and only for a book with notes or one being edited. */
const MarkdownEditor = lazy(async () => ({
  default: (await import('@norn-apps/markdown-editor')).MarkdownEditor,
}))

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
        That item isn’t in your catalogue.{' '}
        <Link to="/library" className="underline">
          Back to the catalogue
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
  const [listing, setListing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)
  // Where the user came from, so going back keeps the category they were looking at.
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/library'
  const fields = useFields()
  const [error, setError] = useState<string | null>(null)
  const credits = library.creditsOf(item)
  const free = useEditions().freeFor.get(item.id)
  const readerId = item.externalIds.urdr
  const book = useReadable(readerId)

  const update = (patch: ItemPatch) =>
    library.update(item.id, patch).then(
      () => setError(null),
      (e: unknown) => setError(message(e)),
    )

  const reading =
    item.type === 'book' && (item.status === 'in-progress' || item.status === 'stopped')
  const percent = item.progress?.percent ?? 0
  const groups = [
    { id: undefined, name: '', values: item.tags },
    ...fields.map((f) => ({ id: f.id, name: f.name, values: item.fields?.[f.id] ?? [] })),
  ].filter((g) => g.values.length > 0)

  return (
    <article>
      <Link
        to={from}
        className="mb-4 inline-flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--fg)]"
      >
        <ArrowLeft aria-hidden size={16} />
        {from.startsWith('/library') ? 'Catalogue' : 'Back'}
      </Link>

      <header className="grid grid-cols-[auto_1fr] grid-rows-[auto_1fr] gap-x-4 gap-y-5 sm:gap-x-6">
        <ItemCover
          item={{ ...item, readerId: item.externalIds.urdr }}
          size={`sm:row-span-2 ${item.type === 'album' ? 'h-36 w-36 sm:h-64 sm:w-64' : 'h-54 w-36 sm:h-96 sm:w-64'}`}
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
          <CopyBadges id={item.id} places className="my-1.5" />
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
                to={`/add?${new URLSearchParams({ q: credits[0].person.name })}`}
                className="text-[var(--muted)] underline"
              >
                More by {credits[0].person.name}
              </Link>
            )}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {item.externalIds.urdr && (
              <ReadButton
                readerId={item.externalIds.urdr}
                begun={item.status === 'in-progress' || Boolean(item.progress)}
              />
            )}
            <button
              ref={editButton}
              type={editing ? 'submit' : 'button'}
              form={editing ? DETAILS_FORM : undefined}
              disabled={saving}
              onClick={(e) => {
                if (editing) return
                // Else the click goes on to submit the form it has just opened.
                e.preventDefault()
                setEditing(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm hover:border-[var(--accent)] disabled:opacity-60"
            >
              {editing ? <Check aria-hidden size={14} /> : <Pencil aria-hidden size={14} />}
              {saving ? 'Saving…' : editing ? 'Done' : 'Edit'}
            </button>
            {item.type === 'book' && (
              <button
                type="button"
                onClick={() => setListing(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm hover:border-[var(--accent)]"
              >
                <ListPlus aria-hidden size={14} />
                Add to a list
              </button>
            )}
            {listing && (
              <AddToList
                entry={{
                  title: item.title,
                  by: credits.map((c) => c.person.name).join(', '),
                  itemId: item.id,
                }}
                onClose={() => setListing(false)}
              />
            )}
          </div>
          {free && !item.externalIds.urdr && (
            <p className="mt-3 text-sm">
              Free to read here:{' '}
              <Link to={`/book/${free.id}`} className="underline">
                {shortTitle(free.title)}
              </Link>
            </p>
          )}
          {readerId && <OtherEditions bookId={readerId} />}
          {item.type === 'album' && (
            <div className="mt-3 space-y-2">
              <AlbumLinks
                artist={credits[0]?.person.name}
                album={item.title}
                bandcamp={item.externalIds.bandcamp ? item.link : undefined}
              />
              {/* Where there's music its page in Listen knows whether the songs are here. */}
              {!hasComputer() && (
                <div className="flex flex-wrap gap-2">
                  <PlayOnBandcamp
                    title={item.title}
                    artist={credits.map((c) => c.person.name).join(' & ')}
                    kept={{
                      id: item.id,
                      bandcamp: item.externalIds.bandcamp
                        ? {
                            id: item.externalIds.bandcamp,
                            url: item.link ?? 'https://bandcamp.com',
                          }
                        : undefined,
                    }}
                    main
                  />
                </div>
              )}
              {hasComputer() && (
                <Link
                  to={`/music?${new URLSearchParams({ album: `item:${item.id}` })}`}
                  className="text-sm underline"
                >
                  Open in your music
                </Link>
              )}
            </div>
          )}
        </div>

        <div className="col-span-2 space-y-4 text-sm sm:col-span-1 sm:col-start-2">
          <div className="grid max-w-sm grid-cols-2 gap-3">
            <div>
              <label htmlFor="status" className="mb-1 block text-xs text-[var(--muted)]">
                Status
              </label>
              <StatusPicker
                id="status"
                type={item.type}
                value={item.status}
                onChange={(status) => void update({ status })}
              />
            </div>
            <div>
              <label htmlFor="ownership" className="mb-1 block text-xs text-[var(--muted)]">
                Ownership
              </label>
              <select
                id="ownership"
                value={item.ownership ?? ''}
                onChange={(e) =>
                  void update({ ownership: OWNERSHIPS.find((o) => o === e.target.value) ?? null })
                }
                className={`${fieldClass} w-full`}
              >
                <option value="">Not set</option>
                {OWNERSHIPS.map((o) => (
                  <option key={o} value={o}>
                    {OWNERSHIP_LABEL[o]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <RatingInput value={item.rating} onChange={(rating) => void update({ rating })} />
          {reading && (
            <div className="max-w-sm">
              <ProgressBar percent={percent} />
              <p className="mt-1.5 text-xs text-[var(--muted)]">
                {item.progress?.page
                  ? `Page ${item.progress.page}${item.pages ? ` of ${item.pages}` : ''} · `
                  : ''}
                {percent}%
              </p>
            </div>
          )}
          {!editing && item.reads?.some(readInWords) && (
            <ul className="text-xs text-[var(--muted)]">
              {item.reads.map((r) => readInWords(r) && <li key={r.id}>{readInWords(r)}</li>)}
            </ul>
          )}
        </div>
      </header>

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-[var(--border)] p-3 text-sm">
          {error}
        </p>
      )}

      {editing ? (
        <section aria-label="Edit" className="mt-6 rounded-md border border-[var(--border)] p-4">
          <dl className="space-y-5">
            {reading && (
              <Field name="Where you are">
                <ProgressEditor item={item} />
              </Field>
            )}
            {item.type === 'book' && (
              <Field name="Dates read">
                <ReadsEditor
                  key={JSON.stringify(item.reads)}
                  item={item}
                  onChange={(reads) => void update({ reads })}
                />
              </Field>
            )}
            <Field name="Categories">
              <Categories groups={groups} />
              <button
                type="button"
                onClick={() => setFiling(true)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm hover:border-[var(--accent)]"
              >
                <FolderPlus aria-hidden size={16} />
                Choose categories
              </button>
              {filing && <CategoryPicker ids={[item.id]} onClose={() => setFiling(false)} />}
            </Field>
            <Field name="Review" htmlFor="review">
              <TextField item={item} field="review" onError={setError} />
            </Field>
            <Field name="Notes for yourself">
              <TextField item={item} field="notes" onError={setError} />
            </Field>
          </dl>
          <DetailsEditor
            item={item}
            saving={saving}
            onSaving={setSaving}
            onDone={() => {
              setEditing(false)
              // Once it can be pressed again.
              setTimeout(() => editButton.current?.focus())
            }}
          />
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
        </section>
      ) : (
        <>
          {book && (
            <div className="mt-6 empty:hidden">
              <Contents book={book} />
            </div>
          )}
          <dl className="mt-6 space-y-5 empty:hidden">
            {groups.length > 0 && (
              <Field name="Categories">
                <Categories groups={groups} />
              </Field>
            )}
            {item.review && (
              <Field name="Review">
                <p className="whitespace-pre-wrap">{item.review}</p>
              </Field>
            )}
            {item.notes && (
              <Field name="Notes for yourself">
                <Suspense fallback={<p className="text-sm whitespace-pre-wrap">{item.notes}</p>}>
                  <MarkdownEditor
                    label="Notes for yourself"
                    value={item.notes}
                    onChange={() => {}}
                    readOnly
                    className="notes-editor text-sm"
                  />
                </Suspense>
              </Field>
            )}
          </dl>
        </>
      )}

      <QuotesEditor of={item} />
      {book && (
        <div className="mt-8">
          <BookSource book={book} />
        </div>
      )}
    </article>
  )
}

function Field({
  name,
  htmlFor,
  children,
}: {
  name: string
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <div>
      <dt className="mb-1.5 text-sm font-medium">
        {htmlFor ? <label htmlFor={htmlFor}>{name}</label> : name}
      </dt>
      <dd>{children}</dd>
    </div>
  )
}

/** The categories it's in, by group, each a link to the rest of that category. */
function Categories({ groups }: { groups: { id?: string; name: string; values: string[] }[] }) {
  return (
    <div className="space-y-2">
      {groups.map((g) => (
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
    </div>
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

  const type = (text: string) => {
    setDraft(text)
    setState('dirty')
    if (pending.current) clearTimeout(pending.current.timer)
    pending.current = { text, timer: setTimeout(() => commit(text), 800) }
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
      {field === 'notes' ? (
        <div className="min-h-24" onBlur={() => commit(draft)}>
          <Suspense>
            <MarkdownEditor
              label="Notes for yourself"
              value={draft}
              onChange={type}
              placeholder={PLACEHOLDER[field]}
              className={`${fieldClass} notes-editor flex min-h-24 cursor-text flex-col focus-within:outline-2 focus-within:outline-[var(--accent)]`}
            />
          </Suspense>
        </div>
      ) : (
        <textarea
          id={field}
          rows={4}
          value={draft}
          onChange={(e) => type(e.target.value)}
          onBlur={() => commit(draft)}
          className={`${fieldClass} w-full`}
          placeholder={PLACEHOLDER[field]}
        />
      )}
      <p className="mt-1 h-4 text-xs text-[var(--muted)]" aria-live="polite">
        {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : ''}
      </p>
    </div>
  )
}

const DETAILS_FORM = 'details-form'

/**
 * Title, people, year, link and cover, for fixing what the source got wrong. "Done" submits it, so
 * a mistake in it keeps the page open for editing.
 */
function DetailsEditor({
  item,
  saving,
  onSaving,
  onDone,
}: {
  item: Item
  /** A save waits its turn while a sync is writing. */
  saving: boolean
  onSaving: (saving: boolean) => void
  onDone: () => void
}) {
  const library = useLibrary()
  const queryClient = useQueryClient()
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
  const [authorsBefore] = useState(() =>
    credits.filter((c) => c.role === 'author').map((c) => c.name),
  )
  const [error, setError] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const sourced = Object.keys(item.externalIds).length > 0

  /** The reader shows the title and authors too, from what it keeps with the user's own file. */
  const renameFile = async () => {
    const readerId = item.externalIds.urdr
    const now = library.getItem(item.id)
    if (!readerId || !now) return
    const authors = library.creditsOf(now).filter((c) => c.role === 'author')
    const names = authors.map((c) => c.person.name)
    if (now.title === item.title && names.join('\n') === authorsBefore.join('\n')) return
    await updateLocalBook(readerId, { title: now.title, authors: names })
    await queryClient.invalidateQueries({ queryKey: ['manifest', readerId] })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!changed) return onDone()
    const y = year.trim() === '' ? null : Number(year)
    if (y !== null && !Number.isInteger(y)) {
      setError('The year must be a whole number.')
      return
    }
    onSaving(true)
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
      await renameFile()
      onDone()
    } catch (err) {
      setError(message(err))
    } finally {
      onSaving(false)
    }
  }

  return (
    <form
      id={DETAILS_FORM}
      onSubmit={(e) => void submit(e)}
      onChange={() => setChanged(true)}
      className="mt-5 grid gap-3 border-t border-[var(--border)] pt-5 text-sm"
    >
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
          {item.editedFields.length > 0 ? `You’ve changed: ${item.editedFields.join(', ')}. ` : ''}
          Fields you change here are kept if the details are refreshed from the source.
        </p>
      )}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-[var(--accent)] px-4 py-1.5 font-medium text-[var(--accent-fg)] disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Done'}
        </button>
        <span role="alert">{error}</span>
      </div>
    </form>
  )
}

function DeleteButton({ onDelete }: { onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <div className="mt-8 flex items-center gap-3 text-sm">
      {confirming ? (
        <>
          <span>Remove this from your catalogue?</span>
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
          Remove from catalogue
        </button>
      )}
    </div>
  )
}
