import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useItems, useLibrary } from '../../fylgja/library/LibraryContext.tsx'
import type { Library } from '../../fylgja/library/library.ts'
import { Cover } from '../../fylgja/ui/Cover.tsx'
import { fieldClass } from '../../fylgja/ui/controls.tsx'
import { player } from './player.ts'
import type { BandcampRelease } from './types.ts'

/** Looks the album up on its page and keeps it in the library, where it syncs like a book. */
async function addRelease(library: Library, address: string): Promise<BandcampRelease> {
  const wanted = /^https?:\/\//i.test(address) ? address : `https://${address}`
  const response = await fetch(`/proxy/bandcamp?url=${encodeURIComponent(wanted)}`)
  if (!response.ok) throw new Error(await response.text())
  const release = (await response.json()) as BandcampRelease
  // An album already in the library, by the same name and artist, is given its Bandcamp page.
  await library.importMany(
    [
      {
        type: 'album',
        title: release.title,
        coverUrl: release.image,
        link: release.url,
        externalIds: { bandcamp: release.id },
        credits: release.artist ? [{ name: release.artist, role: 'artist' }] : [],
        status: 'none',
        tags: [],
        fields: {},
      },
    ],
    [],
    undefined,
    { add: true, fill: true },
  )
  return release
}

export function BandcampView({ query, onAdded }: { query: string; onAdded: () => void }) {
  const library = useLibrary()
  const items = useItems()
  const [address, setAddress] = useState('')
  const [state, setState] = useState<{ busy?: true; error?: string }>({})

  const albums = items
    .flatMap((row) => (row.type === 'album' ? (library.getItem(row.id) ?? []) : []))
    .filter((item) => item.externalIds.bandcamp)
    .map((item) => ({
      item,
      artist: library
        .creditsOf(item)
        .map((c) => c.person.name)
        .join(', '),
    }))
    .filter(({ item, artist }) =>
      `${item.title} ${artist}`.toLowerCase().includes(query.trim().toLowerCase()),
    )

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!address.trim() || state.busy) return
    setState({ busy: true })
    try {
      player.openBandcamp(await addRelease(library, address.trim()))
      setAddress('')
      onAdded()
      setState({})
    } catch (err) {
      setState({ error: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <div>
      <form onSubmit={(e) => void add(e)} className="flex flex-wrap gap-2">
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          aria-label="Address of a Bandcamp album"
          placeholder="Paste a Bandcamp album address, like artist.bandcamp.com/album/name"
          className={`${fieldClass} min-w-64 flex-1`}
        />
        <button
          type="submit"
          disabled={state.busy || !address.trim()}
          className="flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-fg disabled:opacity-50"
        >
          <Plus className="size-4" aria-hidden /> {state.busy ? 'Looking…' : 'Add'}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="mt-2 text-sm">
          {state.error}
        </p>
      )}
      <p className="mt-2 text-xs text-muted">
        These play in Bandcamp’s own player, which plays what the artist lets anyone hear. For an
        album you’ve bought, download it from Bandcamp into your music folder and look for music
        again.
      </p>
      <ul className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-4 gap-y-6">
        {albums.map(({ item, artist }) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() =>
                player.openBandcamp({
                  id: item.externalIds.bandcamp!,
                  title: item.title,
                  artist,
                  url: item.link ?? 'https://bandcamp.com',
                })
              }
              aria-label={`Play ${item.title}`}
              className="block w-full rounded-sm hover:opacity-85"
            >
              <Cover
                url={item.coverUrl}
                title={item.title}
                byline={artist}
                type="album"
                size="aspect-square w-full"
              />
            </button>
            <Link
              to={`/item/${item.id}`}
              className="mt-2 block truncate text-sm font-medium hover:underline"
            >
              {item.title}
            </Link>
            <p className="truncate text-xs text-muted">{artist}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}
