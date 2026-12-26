import { expect, it } from 'vitest'
import { darkLyricsUrl, isMetal, musicLinks } from './links.ts'
import type { Track } from './types.ts'

it('makes DarkLyrics addresses as the site does', () => {
  expect(darkLyricsUrl('The Black Dahlia Murder')).toBe(
    'http://www.darklyrics.com/t/theblackdahliamurder.html',
  )
  expect(darkLyricsUrl('Motörhead')).toBe('http://www.darklyrics.com/m/motorhead.html')
  expect(darkLyricsUrl('1349')).toBe('http://www.darklyrics.com/19/1349.html')
  expect(darkLyricsUrl('聖飢魔II')).toBe('http://www.darklyrics.com/i/ii.html')
  expect(darkLyricsUrl('???')).toBeUndefined()
})

it('leaves the metal sites out for other music', () => {
  const labels = (metal?: boolean) =>
    musicLinks({ artist: 'A', album: 'B', metal }).map((l) => l.label)
  expect(labels()).toEqual(['Bandcamp', 'Metallum', 'DarkLyrics'])
  expect(labels(false)).toEqual(['Bandcamp'])
  expect(musicLinks({ artist: 'A & C', album: 'B' })[0].url).toBe(
    'https://bandcamp.com/search?q=A+%26+C+B&item_type=a',
  )
  expect(musicLinks({ artist: 'A', bandcamp: 'https://a.bandcamp.com' })[0].url).toBe(
    'https://a.bandcamp.com',
  )
})

it('knows metal by genre or folder', () => {
  const t = (path: string, genre?: string) => ({ path, genre }) as Track
  expect(isMetal([t('x/1.mp3', 'Black Metal')])).toBe(true)
  expect(isMetal([t('metal/pagan/1.mp3', 'Rock')])).toBe(true)
  expect(isMetal([t('ambient/Metal Song.mp3', 'Ambient')])).toBe(false)
})
