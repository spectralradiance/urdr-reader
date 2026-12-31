import { Heart, Tag } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useLibrary } from '../../fylgja/library/LibraryContext.tsx'
import { fieldClass, TagEditor } from '../../fylgja/ui/controls.tsx'
import { Dialog } from '../../fylgja/ui/Dialog.tsx'
import { compareNames } from './collection.ts'
import { isNobody, OTHER, SHELF_NAMES } from './genres.ts'
import type { useKept } from './marks.tsx'
import { nameKey, type Entry } from './merge.ts'

type Kept = ReturnType<typeof useKept>

/** Every genre there is to choose from: the shelves and the user's own, A to Z. */
export const genreNames = (kept: Kept) =>
  [...new Set([...SHELF_NAMES, ...[...kept.artists.values()].flatMap((a) => a.genres)])].toSorted(
    (a, b) => a.localeCompare(b),
  )

/** The page of who plays a genre. */
export const genreUrl = (genre: string) =>
  `/music?${new URLSearchParams({ view: 'artists', genre })}`

/** A genre typed in another case is the one there is. */
const asKnown = (typed: readonly string[], known: readonly string[]) =>
  typed.map((t) => known.find((k) => k.toLowerCase() === t.toLowerCase()) ?? t)

/** What one artist plays, on their page. */
export function ArtistGenres({ name, kept, from }: { name: string; kept: Kept; from?: string }) {
  const library = useLibrary()
  const [failed, setFailed] = useState(false)
  const artist = kept.artists.get(nameKey(name))
  const genres = artist?.genres ?? []
  const known = genreNames(kept)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-muted">Genres</span>
      <TagEditor
        tags={genres}
        suggestions={known}
        linkTo={genreUrl}
        noun="genre"
        nounPlural="genres"
        onChange={(next) => {
          setFailed(false)
          library
            .setGenres([{ id: artist?.id, name }], asKnown(next, known))
            .catch(() => setFailed(true))
        }}
      />
      {failed ? (
        <span role="alert">That couldn’t be saved.</span>
      ) : (
        !genres.length &&
        from && (
          <span className="text-xs text-muted">
            From the files:{' '}
            <Link to={genreUrl(from)} className="underline hover:text-fg">
              {from}
            </Link>
          </span>
        )
      )}
    </div>
  )
}

/** Gives many artists the same genres at once. */
function SetGenres({ names, kept, onClose }: { names: string[]; kept: Kept; onClose: () => void }) {
  const library = useLibrary()
  const [genres, setGenres] = useState<string[]>([])
  const [state, setState] = useState<'busy' | 'failed' | null>(null)
  const known = genreNames(kept)
  const save = (next: string[]) => {
    setState('busy')
    library
      .setGenres(
        names.map((name) => ({ id: kept.artists.get(nameKey(name))?.id, name })),
        next,
      )
      .then(onClose, () => setState('failed'))
  }
  return (
    <Dialog
      title={names.length === 1 ? `What ${names[0]} plays` : `What these ${names.length} play`}
      onClose={onClose}
    >
      <p className="mb-3 text-sm text-muted">
        Choose a genre or type one of your own. With several, each album goes where its songs’ own
        tags point, or else under the first.
      </p>
      <div className="rounded-md border border-border p-2">
        <TagEditor
          tags={genres}
          suggestions={known}
          noun="genre"
          nounPlural="genres"
          onChange={(next) => setGenres([...new Set(asKnown(next, known))])}
        />
      </div>
      <div className="mt-3 flex min-h-0 flex-wrap gap-1.5 overflow-y-auto">
        {known
          .filter((g) => !genres.includes(g))
          .map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenres([...genres, g])}
              className="rounded-full border border-border px-2.5 py-0.5 text-xs hover:bg-surface-2"
            >
              {g}
            </button>
          ))}
      </div>
      {state === 'failed' && (
        <p role="alert" className="mt-3 text-sm">
          That couldn’t be saved.
        </p>
      )}
      <div className="mt-4 flex items-center gap-4 text-sm">
        <button
          type="button"
          disabled={!genres.length || state === 'busy'}
          onClick={() => save(genres)}
          className="rounded-full bg-accent px-4 py-1.5 font-medium text-accent-fg disabled:opacity-50"
        >
          Save
        </button>
        <button
          type="button"
          disabled={state === 'busy'}
          onClick={() => save([])}
          className="text-muted underline hover:text-fg"
        >
          Go by the files instead
        </button>
      </div>
    </Dialog>
  )
}

export function Artists({
  albums,
  alone,
  kept,
  genres,
  genre,
  onGenre,
  onChoose,
}: {
  albums: Entry[]
  /** Artists without an album. */
  alone: string[]
  kept: Kept
  /** What each plays, by `nameKey`. */
  genres: ReadonlyMap<string, string>
  /** The only genre to show. */
  genre: string | null
  onGenre: (genre: string) => void
  onChoose: (name: string) => void
}) {
  const [choosing, setChoosing] = useState(false)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [setting, setSetting] = useState(false)

  const all = useMemo(() => {
    const rows = new Map<string, { name: string; albums: number }>()
    for (const name of alone) rows.set(nameKey(name), { name, albums: 0 })
    for (const a of albums) {
      const row = rows.get(nameKey(a.artist))
      if (row) row.albums++
      else rows.set(nameKey(a.artist), { name: a.artist, albums: 1 })
    }
    return [...rows]
      .map(([key, row]) => {
        const artist = kept.artists.get(key)
        const own = artist?.genres ?? []
        return {
          ...row,
          key,
          liked: artist?.liked ?? false,
          own: own.length > 0,
          genres: own.length ? own : [genres.get(key) ?? OTHER],
        }
      })
      .toSorted((a, b) => compareNames(a.name, b.name))
  }, [albums, alone, kept.artists, genres])
  const counts = new Map<string, number>()
  for (const g of all.flatMap((a) => a.genres)) counts.set(g, (counts.get(g) ?? 0) + 1)
  const shown = all.filter(
    (a) => (!genre || a.genres.includes(genre)) && !(choosing && isNobody(a.name)),
  )
  // Those a search has hidden aren't changed.
  const picked = shown.filter((a) => chosen.has(a.key))

  const toggle = (key: string) => {
    const next = new Set(chosen)
    if (!next.delete(key)) next.add(key)
    setChosen(next)
  }
  return (
    <>
      {genre && (
        <p className="-mt-3 mb-4 text-sm text-muted">
          {shown.length.toLocaleString()} {shown.length === 1 ? 'artist' : 'artists'} ·{' '}
          <Link to={`/music?${new URLSearchParams({ genre })}`} className="underline hover:text-fg">
            Albums in this genre
          </Link>
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <select
          value={genre ?? ''}
          onChange={(e) => onGenre(e.target.value)}
          aria-label="Genre"
          className={fieldClass}
        >
          <option value="">All genres</option>
          {[...counts]
            .toSorted(([a], [b]) => a.localeCompare(b))
            .map(([name, n]) => (
              <option key={name} value={name}>
                {name} ({n})
              </option>
            ))}
          {genre && !counts.has(genre) && <option value={genre}>{genre} (0)</option>}
        </select>
        <button
          type="button"
          aria-pressed={choosing}
          onClick={() => {
            setChoosing(!choosing)
            setChosen(new Set())
          }}
          className="flex items-center gap-1.5 rounded-full border border-border px-4 py-1.5 hover:bg-surface-2"
        >
          <Tag className="size-4" aria-hidden /> {choosing ? 'Done' : 'Set genres'}
        </button>
        {choosing && (
          <>
            <button
              type="button"
              onClick={() =>
                setChosen(new Set(picked.length === shown.length ? [] : shown.map((a) => a.key)))
              }
              className="text-muted underline hover:text-fg"
            >
              {shown.length > 0 && picked.length === shown.length ? 'Choose none' : 'Choose all'}
            </button>
            <button
              type="button"
              disabled={!picked.length}
              onClick={() => setSetting(true)}
              className="rounded-full bg-accent px-4 py-1.5 font-medium text-accent-fg disabled:opacity-50"
            >
              {picked.length ? `Set for ${picked.length}…` : 'Choose some artists'}
            </button>
          </>
        )}
      </div>
      {shown.length ? (
        <ul className="gap-x-8 sm:columns-2 lg:columns-3">
          {shown.map((a) => (
            <li
              key={a.key}
              className={`flex break-inside-avoid items-baseline rounded pr-2 hover:bg-surface touch:items-center ${choosing && chosen.has(a.key) ? 'bg-surface-2 text-accent' : ''}`}
            >
              <button
                type="button"
                aria-pressed={choosing ? chosen.has(a.key) : undefined}
                onClick={() => (choosing ? toggle(a.key) : onChoose(a.name))}
                className="flex min-w-0 flex-1 items-baseline gap-2 px-2 py-1.5 text-left text-sm touch:items-center"
              >
                {choosing && (
                  <span
                    aria-hidden
                    className={`size-3.5 shrink-0 self-center rounded border ${chosen.has(a.key) ? 'border-accent bg-accent' : 'border-muted'}`}
                  />
                )}
                <span className="truncate">{a.name}</span>
                <span className="shrink-0 text-xs text-muted">{a.albums || 'no albums'}</span>
                {a.liked && (
                  <Heart
                    className="size-3.5 shrink-0 self-center fill-current text-accent"
                    aria-label="Liked"
                  />
                )}
              </button>
              <span
                title={a.own ? 'Set by you' : 'From the files'}
                className={`max-w-[45%] shrink-0 truncate text-xs ${a.own ? '' : 'text-muted'}`}
              >
                {a.genres.map((g, i) => (
                  <Fragment key={g}>
                    {i > 0 && ', '}
                    {choosing || g === genre ? (
                      g
                    ) : (
                      <button
                        type="button"
                        onClick={() => onGenre(g)}
                        className="hover:text-fg hover:underline"
                      >
                        {g}
                      </button>
                    )}
                  </Fragment>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-12 text-center text-sm text-muted">Nothing here.</p>
      )}
      {setting && (
        <SetGenres
          names={picked.map((a) => a.name)}
          kept={kept}
          onClose={() => {
            setSetting(false)
            setChosen(new Set())
          }}
        />
      )}
    </>
  )
}
