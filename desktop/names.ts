import type { Track } from '../src/features/music/types.ts'

/**
 * Old tags in Russian or Ukrainian often don't say which alphabet they're in, and are then read as
 * Western European: "Аркона" comes out as "Àðêîíà". These turn such names back.
 */

/** Each letter's byte, whether it was read as Windows-1252 or as Latin-1. */
const BYTES = new Map<string, number>()
{
  const western = new TextDecoder('windows-1252')
  for (let b = 0x80; b < 0x100; b++) {
    BYTES.set(String.fromCharCode(b), b)
    BYTES.set(western.decode(Uint8Array.of(b)), b)
  }
}
const cyrillic = new TextDecoder('windows-1251')

/** The letters of the Cyrillic alphabets, as they look when misread. ¸ is ё; ³ and ¿ are і and ї. */
const LETTER = 'À-ÿ¨¸ª¯²³´¿¥º'
const WORD = new RegExp(`[A-Za-z${LETTER}]+`, 'g')
const MISREAD = new RegExp(`[${LETTER}]`)
/** A plain i is in here because Ukrainian was often typed with one. */
const WHOLE = new RegExp(`^[${LETTER}iI]+$`)

/** The words with misread letters, or null when one mixes them with plain letters, as "Jääportit" does. */
function misread(name: string): string[] | null {
  const words = (name.match(WORD) ?? []).filter((w) => MISREAD.test(w))
  return words.every((w) => WHOLE.test(w)) ? words : null
}

function reread(name: string): string {
  if ([...name].some((c) => c > '\x7f' && !BYTES.has(c))) return name
  return cyrillic.decode(Uint8Array.from(name, (c) => BYTES.get(c) ?? c.charCodeAt(0)))
}

/**
 * A song with its misread names put right. One name has to leave no doubt, with a word of three
 * such letters or more; shorter ones in the same song's tags are then taken to be misread too.
 */
export function mendNames(track: Track): Track {
  const names = [track.title, track.artist, track.album, track.albumArtist ?? '']
  if (!names.some((n) => misread(n)?.some((w) => w.length >= 3))) return track
  const mend = (name: string) => (misread(name)?.length ? reread(name) : name)
  return {
    ...track,
    title: mend(track.title),
    artist: mend(track.artist),
    album: mend(track.album),
    albumArtist: track.albumArtist && mend(track.albumArtist),
  }
}
