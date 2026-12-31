import { expect, it } from 'vitest'
import { byArtist } from './byArtist.ts'

const album = (artist: string, title: string, year?: number) => ({
  key: `${artist}/${title}`,
  title,
  artist,
  year,
  tracks: [],
})

it('puts albums under their artists, A to Z, oldest first, and those of nobody last', () => {
  const groups = byArtist([
    album('Various artists', 'Mix'),
    album('The Beatles', 'Help!', 1965),
    album('1349', 'Hellfire'),
    album('Beatles', 'Abbey Road', 1969),
    album('Beatles', 'Please Please Me', 1963),
    album('Ásgeir', 'In the Silence'),
  ])
  expect(groups.map((g) => [g.letter, g.name])).toEqual([
    ['A', 'Ásgeir'],
    ['B', 'The Beatles'],
    ['#', '1349'],
    ['#', 'Various artists'],
  ])
  expect(groups[1].albums.map((a) => a.title)).toEqual(['Please Please Me', 'Help!', 'Abbey Road'])
})
