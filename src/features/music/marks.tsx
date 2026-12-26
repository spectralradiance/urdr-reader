import { Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useItems, useLibrary, useLibraryVersion } from '../../fylgja/library/LibraryContext.tsx'
import type { Library } from '../../fylgja/library/library.ts'
import { nameKey, type Entry, type KeptAlbum } from './merge.ts'

/** The mark the button puts on an album or artist. Any other tag on an album works as one too. */
export const INSPIRATION = 'Inspiration'

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()
export const has = (marks: readonly string[] | undefined, mark: string) =>
  marks?.some((m) => same(m, mark)) ?? false

/** The library's albums, and the artists the user has marked as a whole. */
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
          tags: item.tags,
        },
      ]
    })
    const authors = new Set(library.authors().map((a) => a.person.id))
    const artists = new Map(
      library
        .people()
        .filter(({ person }) => person.categories && !authors.has(person.id))
        .map(({ person }) => [
          nameKey(person.name),
          { name: person.name, marks: person.categories! },
        ]),
    )
    const marks = new Map<string, string>()
    for (const m of [
      ...albums.flatMap((a) => a.tags),
      ...[...artists.values()].flatMap((a) => a.marks),
    ])
      if (!marks.has(m.toLocaleLowerCase())) marks.set(m.toLocaleLowerCase(), m)
    return { albums, artists, marks: [...marks.values()].toSorted((a, b) => a.localeCompare(b)) }
  }, [library, items, version])
}

/** Marks an album, giving it a page in the library if it has none. */
async function markAlbum(library: Library, album: Entry, on: boolean) {
  const item = album.kept && library.getItem(album.kept.id)
  if (item)
    return library.update(item.id, {
      tags: on ? [...item.tags, INSPIRATION] : item.tags.filter((t) => !same(t, INSPIRATION)),
    })
  return library.importMany([
    {
      type: 'album',
      title: album.title,
      year: album.year,
      credits: [{ name: album.artist, role: 'artist' }],
      status: 'none',
      ownership: 'owned',
      tags: [INSPIRATION],
      fields: {},
    },
  ])
}

export function MarkAlbum({ album }: { album: Entry }) {
  const library = useLibrary()
  return (
    <MarkButton
      on={has(album.kept?.tags, INSPIRATION)}
      onSet={(on) => markAlbum(library, album, on)}
    />
  )
}

export function MarkArtist({ name, marks }: { name: string; marks?: string[] }) {
  const library = useLibrary()
  return (
    <MarkButton
      on={has(marks, INSPIRATION)}
      onSet={(on) =>
        library.categorizeByName(name, (old) =>
          on ? [...old, INSPIRATION] : old.filter((c) => !same(c, INSPIRATION)),
        )
      }
    />
  )
}

function MarkButton({ on, onSet }: { on: boolean; onSet: (on: boolean) => Promise<unknown> }) {
  const [state, setState] = useState<'busy' | 'failed' | null>(null)
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={state === 'busy'}
      onClick={() => {
        setState('busy')
        onSet(!on).then(
          () => setState(null),
          () => setState('failed'),
        )
      }}
      className={`flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm hover:bg-surface-2 ${on ? 'border-accent text-accent' : 'border-border'}`}
    >
      <Sparkles className="size-4" fill={on ? 'currentColor' : 'none'} aria-hidden />
      {state === 'failed' ? 'That couldn’t be saved' : INSPIRATION}
    </button>
  )
}
