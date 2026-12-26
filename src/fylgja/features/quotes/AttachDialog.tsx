import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'
import { findLineInBook } from '../../../books/bookLines.ts'
import type { LineHit, LineSearch } from '../../../books/findLine.ts'
import type { Library, SavedQuote } from '../../library/library.ts'
import { useLibrary } from '../../library/LibraryContext.tsx'
import type { Quote } from '../../model/types.ts'
import type { FoundQuote } from '../../sources/wikiquote.ts'
import { WIKIQUOTE } from '../../sources/wikiquote.ts'
import { Dialog } from '../../ui/Dialog.tsx'
import { fieldClass } from '../../ui/controls.tsx'
import {
  itemPlace,
  locationFor,
  personPlace,
  searchPlaces,
  suggestPlaces,
  type Place,
} from './suggest.ts'

/** A line found, the one it's at already, or none. */
type Line = LineHit | 'same' | null | undefined

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Where a saved quote is now, then the author or their other books. */
function placesFor(library: Library, { item, person }: SavedQuote): Place[] {
  const people = item ? library.creditsOf(item).map((c) => c.person) : [person]
  return [
    ...(item ? [itemPlace(library, item)] : []),
    ...people.map(personPlace),
    ...(person
      ? library
          .allItems()
          .filter((i) => i.type !== 'album' && i.credits.some((c) => c.personId === person.id))
          .map((i) => itemPlace(library, i))
          .slice(0, 8)
      : []),
  ]
}

/**
 * Chooses what a quote is kept with: an author, a book, or a line in a book that can be read
 * here. For a quote just found it saves it; for one already saved it moves it.
 */
export function AttachDialog({
  onClose,
  ...quote
}: { onClose: () => void } & (
  { found: FoundQuote; saved?: undefined } | { saved: SavedQuote; found?: undefined }
)) {
  const { found, saved } = quote
  const library = useLibrary()
  // Settled when it opens, so the list doesn't shift while choosing.
  const [near] = useState(() => (found ? suggestPlaces(library, found) : placesFor(library, saved)))
  const [typed, setTyped] = useState('')
  const [chosen, setChosen] = useState<Place | undefined>(near[0])
  /** Undefined until one is picked. */
  const [picked, setPicked] = useState<Line>()
  const [asked, setAsked] = useState(found?.text ?? saved!.quote.text)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const text = found?.text ?? saved!.quote.text
  const matches = searchPlaces(library, typed)
  const shown = typed.trim() ? matches : near
  // One picked from a search stays in view when the search is cleared.
  const places = chosen && !shown.some((p) => p.key === chosen.key) ? [chosen, ...shown] : shown
  const book = chosen && 'item' in chosen ? chosen.item?.externalIds.urdr : undefined

  const search = useQuery({
    queryKey: ['find-line', book, asked],
    queryFn: () => findLineInBook(book!, asked),
    enabled: book !== undefined,
    retry: false,
    gcTime: 60_000,
  })
  // The line it already has stays unless another is picked; else the only place it's found.
  const now = saved?.quote.passage
  const had = now && saved.owner.id === chosen?.owner?.id ? now : undefined
  const only =
    book && search.data?.hits.length === 1 && !search.data.partial ? search.data.hits[0] : null
  const line: Line = picked === undefined ? (had ? 'same' : only) : picked

  const pick = (place: Place) => {
    setChosen(place)
    setPicked(undefined)
    setAsked(text)
  }

  const save = async () => {
    if (!chosen) return
    setBusy(true)
    try {
      const owner = chosen.owner ?? {
        kind: 'person' as const,
        id: await library.personNamed(chosen.newName),
      }
      const passage: Quote['passage'] =
        line === 'same'
          ? had
          : line && book
            ? { bookId: book, chapterIndex: line.chapterIndex, start: line.start, end: line.end }
            : undefined
      const chapter = typeof line === 'object' ? line?.chapterTitle : undefined
      if (saved) await library.attachQuote(saved.owner, saved.quote.id, owner, passage, chapter)
      else
        await library.saveQuote(owner, {
          text: found.text,
          location: locationFor(found, chosen) ?? chapter,
          note: found.original,
          source: { name: WIKIQUOTE.name, url: found.url },
          passage,
        })
      onClose()
    } catch (e) {
      setError(message(e))
      setBusy(false)
    }
  }

  return (
    <Dialog title={saved ? 'Attach this quote' : 'Save this quote'} onClose={onClose}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto text-sm">
        <blockquote className="line-clamp-4 border-l-2 border-[var(--accent)] pl-3 whitespace-pre-wrap">
          {text}
        </blockquote>
        <fieldset>
          <legend className="mb-1.5 font-medium">Keep it with</legend>
          <input
            type="search"
            aria-label="Find a book or an author"
            placeholder="Find a book or an author"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className={`${fieldClass} mb-2 w-full`}
          />
          {places.map((p) => (
            <label key={p.key} className="flex cursor-pointer items-start gap-2 py-1">
              <input
                type="radio"
                name="place"
                className="mt-1"
                checked={chosen?.key === p.key}
                onChange={() => pick(p)}
              />
              <span>
                {p.label}
                <span className="block text-xs text-[var(--muted)]">{p.detail}</span>
              </span>
            </label>
          ))}
          {places.length === 0 && (
            <p className="text-[var(--muted)]">Type a title or a name to choose where it goes.</p>
          )}
        </fieldset>
        {book && (
          <LinePicker
            key={chosen!.key}
            search={search}
            line={line}
            canKeep={had !== undefined}
            onPick={setPicked}
            onLook={(words) => {
              setPicked(undefined)
              setAsked(words || text)
            }}
          />
        )}
      </div>
      <div className="mt-4 flex items-center gap-3 text-sm">
        <button
          type="button"
          disabled={!chosen || busy}
          onClick={() => void save()}
          className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-fg)] disabled:opacity-60"
        >
          {line ? 'Attach to this line' : 'Save'}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </Dialog>
  )
}

/** The lines of the book the quote could be. */
function LinePicker({
  search,
  line,
  canKeep,
  onPick,
  onLook,
}: {
  search: UseQueryResult<LineSearch>
  line: Line
  /** Whether the quote is at a line in this book now. */
  canKeep: boolean
  onPick: (line: Line) => void
  onLook: (words: string) => void
}) {
  const [words, setWords] = useState('')
  const { hits = [], partial } = search.data ?? {}
  const same = (a: LineHit, b: Line) =>
    typeof b === 'object' &&
    a.chapterIndex === b?.chapterIndex &&
    a.start.block === b.start.block &&
    a.start.offset === b.start.offset
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">Its line in the book</legend>
      <p aria-live="polite" className="mb-1 text-[var(--muted)]">
        {search.isLoading
          ? 'Looking through the book…'
          : search.error
            ? message(search.error)
            : hits.length === 0
              ? 'Those words aren’t in this book. It may be another edition or translation; try a few words from the line below.'
              : partial
                ? 'Only part of it is in this edition:'
                : `Found ${hits.length === 1 ? 'once' : hits.length === 20 ? 'many times' : `${hits.length} times`}:`}
      </p>
      {(hits.length > 0 || canKeep) && (
        <div className="max-h-56 overflow-y-auto">
          {canKeep && (
            <label className="flex cursor-pointer items-start gap-2 py-1">
              <input
                type="radio"
                name="line"
                className="mt-1"
                checked={line === 'same'}
                onChange={() => onPick('same')}
              />
              Where it is now
            </label>
          )}
          <label className="flex cursor-pointer items-start gap-2 py-1">
            <input
              type="radio"
              name="line"
              className="mt-1"
              checked={!line}
              onChange={() => onPick(null)}
            />
            No particular line
          </label>
          {hits.map((h) => (
            <label
              key={`${h.chapterIndex}/${h.start.block}/${h.start.offset}`}
              className="flex cursor-pointer items-start gap-2 py-1"
            >
              <input
                type="radio"
                name="line"
                aria-label={`${h.chapterTitle}: ${h.match.slice(0, 80)}`}
                className="mt-1"
                checked={same(h, line)}
                onChange={() => onPick(h)}
              />
              <span>
                <span className="block text-xs text-[var(--muted)]">{h.chapterTitle}</span>
                <span className="text-[var(--muted)]">{h.before}</span>
                <mark className="bg-[var(--surface-2)] text-[var(--fg)]">
                  {h.match.length > 300 ? `${h.match.slice(0, 300)}…` : h.match}
                </mark>
                <span className="text-[var(--muted)]">{h.after}</span>
              </span>
            </label>
          ))}
        </div>
      )}
      {!search.isLoading && !search.error && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            onLook(words.trim())
          }}
        >
          <input
            type="search"
            aria-label="Words from the line"
            placeholder="Other words from the line"
            value={words}
            onChange={(e) => setWords(e.target.value)}
            className={`${fieldClass} min-w-0 flex-1`}
          />
          <button
            type="submit"
            className="rounded-md border border-[var(--border)] px-3 py-1.5 hover:border-[var(--accent)]"
          >
            Look
          </button>
        </form>
      )}
    </fieldset>
  )
}
