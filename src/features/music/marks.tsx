import { Heart } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useItems, useLibrary, useLibraryVersion } from '../../fylgja/library/LibraryContext.tsx'
import type { Library } from '../../fylgja/library/library.ts'
import { nameKey, type Entry, type KeptAlbum } from './merge.ts'

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()
export const has = (marks: readonly string[] | undefined, mark: string) =>
  marks?.some((m) => same(m, mark)) ?? false

/** The library's albums, and the artists the user has liked or marked as a whole. */
export function useKept() {
  const library = useLibrary()
  const items = useItems()
  const version = useLibraryVersion()
  return useMemo(() => {
    void version // Artists' marks aren't in the items, but change with them.
    const albums = items.flatMap((row): KeptAlbum[] => {
      const item = row.type === 'album' ? library.getItem(row.id) : undefined
      if (!item) return []
      return [
        {
          id: item.id,
          title: item.title,
          artist: row.people.join(' & '),
          year: item.year,
          coverUrl: item.coverUrl,
          bandcamp: item.externalIds.bandcamp
            ? { id: item.externalIds.bandcamp, url: item.link ?? 'https://bandcamp.com' }
            : undefined,
          liked: item.best ?? false,
          tags: item.tags,
        },
      ]
    })
    const authors = new Set(library.authors().map((a) => a.person.id))
    const artists = new Map<
      string,
      { id: string; name: string; liked: boolean; marks: string[]; genres: string[] }
    >()
    for (const { person } of library.people()) {
      const { best, categories, genres } = person
      // A writer's marks belong to their books; only someone with music has genres.
      const plays = !authors.has(person.id)
      if (!genres && !(plays && (best || categories))) continue
      const known = artists.get(nameKey(person.name))
      artists.set(nameKey(person.name), {
        id: genres || !known ? person.id : known.id,
        name: person.name,
        liked: (plays && best) || known?.liked || false,
        marks: [...(known?.marks ?? []), ...((plays && categories) || [])],
        genres: genres ?? known?.genres ?? [],
      })
    }
    const marks = new Map<string, string>()
    for (const m of [
      ...albums.flatMap((a) => a.tags),
      ...[...artists.values()].flatMap((a) => a.marks),
    ])
      if (!marks.has(m.toLocaleLowerCase())) marks.set(m.toLocaleLowerCase(), m)
    return { albums, artists, marks: [...marks.values()].toSorted((a, b) => a.localeCompare(b)) }
  }, [library, items, version])
}

/** Likes an album, giving it a page in the library if it has none. */
async function likeAlbum(library: Library, album: Entry, liked: boolean) {
  if (album.kept) return library.update(album.kept.id, { best: liked })
  return library.importMany([
    {
      type: 'album',
      title: album.title,
      year: album.year,
      credits: [{ name: album.artist, role: 'artist' }],
      status: 'none',
      ownership: 'owned',
      best: true,
      tags: [],
      fields: {},
    },
  ])
}

export function LikeAlbum({ album, small }: { album: Entry; small?: boolean }) {
  const library = useLibrary()
  return (
    <LikeButton
      name={album.title}
      on={album.kept?.liked ?? false}
      onSet={(on) => likeAlbum(library, album, on)}
      small={small}
    />
  )
}

export function LikeArtist({ name, liked = false }: { name: string; liked?: boolean }) {
  const library = useLibrary()
  return <LikeButton name={name} on={liked} onSet={(on) => library.likeByName(name, on)} />
}

function LikeButton({
  name,
  on,
  onSet,
  small = false,
}: {
  name: string
  on: boolean
  onSet: (on: boolean) => Promise<unknown>
  /** Just the heart, to go on a cover. */
  small?: boolean
}) {
  const [state, setState] = useState<'busy' | 'failed' | null>(null)
  const label = state === 'failed' ? 'That couldn’t be saved' : on ? 'Liked' : 'Like'
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={small ? `Like ${name}` : undefined}
      title={small ? label : undefined}
      disabled={state === 'busy'}
      onClick={() => {
        setState('busy')
        onSet(!on).then(
          () => setState(null),
          () => setState('failed'),
        )
      }}
      className={`flex items-center gap-1.5 border text-sm ${
        small
          ? 'rounded-md bg-surface p-1.5 hover:border-accent'
          : 'rounded-full px-4 py-1.5 hover:bg-surface-2'
      } ${on ? 'border-accent text-accent' : 'border-border'}`}
    >
      <Heart className="size-4" fill={on ? 'currentColor' : 'none'} aria-hidden />
      {!small && label}
    </button>
  )
}
