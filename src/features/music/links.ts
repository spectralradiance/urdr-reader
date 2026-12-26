import type { Track } from './types.ts'

/** Where to read about, hear and buy a record. All of them open in the user's own browser. */
export interface MusicLink {
  label: string
  url: string
  title: string
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** DarkLyrics has a page for each band, at its first letter; bands beginning with a number share one. */
export function darkLyricsUrl(artist: string): string | undefined {
  const name = plain(artist).replace(/[^a-z0-9]/g, '')
  if (!name) return undefined
  return `http://www.darklyrics.com/${/^\d/.test(name) ? '19' : name[0]}/${name}.html`
}

/** Whether songs are metal, by their genre or the folders they're in. */
export const isMetal = (tracks: readonly Track[]) =>
  tracks.some((t) =>
    /metal|deathcore|grindcore|thrash|doom|sludge/i.test(
      `${t.genre ?? ''} ${t.path.split('/').slice(0, -1).join(' ')}`,
    ),
  )

export function musicLinks({
  artist,
  album,
  bandcamp,
  metal = true,
}: {
  artist?: string
  album?: string
  /** Its own page there, when known. */
  bandcamp?: string
  /** False when it's known to be something else, which the two metal sites leave out. */
  metal?: boolean
}): MusicLink[] {
  const wanted = [artist, album].filter(Boolean).join(' ')
  const search = new URLSearchParams({ q: wanted, item_type: album ? 'a' : 'b' })
  const lyrics = artist && darkLyricsUrl(artist)
  return [
    {
      label: 'Bandcamp',
      url: bandcamp ?? `https://bandcamp.com/search?${search}`,
      title: bandcamp ? 'Its page on Bandcamp' : 'Look for it on Bandcamp',
    },
    ...(metal && artist
      ? [
          {
            label: 'Metallum',
            url: `https://www.metal-archives.com/search?${new URLSearchParams({ searchString: artist, type: 'band_name' })}`,
            title: `${artist} in Encyclopaedia Metallum`,
          },
        ]
      : []),
    ...(metal && lyrics
      ? [{ label: 'DarkLyrics', url: lyrics, title: `Lyrics by ${artist} on DarkLyrics` }]
      : []),
  ]
}
