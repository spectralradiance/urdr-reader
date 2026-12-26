import { describe, expect, it } from 'vitest'
import { albumGenres, byGenre, shelfOf } from './genres.ts'
import type { Entry } from './merge.ts'
import type { Track } from './types.ts'

const album = (key: string, artist: string, path = '', ...genres: (string | undefined)[]) =>
  ({
    key,
    title: key,
    artist,
    tracks: genres.map((genre) => ({ path, genre }) as Track),
  }) satisfies Entry

describe('shelves', () => {
  it.each([
    ['Atmospheric Black Metal/Ambient', 'Black Metal'],
    ['Pagan Black Metal', 'Black Metal'],
    ['Black/Folk/Viking Metal', 'Folk, Pagan & Viking Metal'],
    ['Folk', 'Folk & World'],
    ['Melodic Death metal', 'Melodic Death Metal'],
    ['Heavy Metal', 'Metal'],
    ['Alternative & Punk', 'Rock & Alternative'],
    ['Drum & Bass', 'Drum & Bass and Dubstep'],
    ['Drum`n Bass', 'Drum & Bass and Dubstep'],
    ['IDM, Experimental, Minimal, Ambient', 'IDM'],
    ['Electronica/Dance', 'Acid, House & Techno'],
    ['Electronica', 'Electronic'],
    ['Trip-Hop', 'Hip-Hop & Trip-Hop'],
    ['Video Game Music', 'Soundtracks & Games'],
    ['Synthpop', 'Pop'],
  ])('%s', (genre, shelf) => expect(shelfOf(genre)).toBe(shelf))

  it('takes no genre from words that aren’t one', () => {
    for (const g of ['Other', 'genre', '<Unknown>', ' ', 'example.com'])
      expect(shelfOf(g)).toBeNull()
  })
})

it('goes by the songs, then the artist, then the folder', () => {
  const genres = albumGenres([
    album('tagged', 'One', 'metal/One/a/1.mp3', 'Ambient', 'Ambient', 'Black Metal'),
    album('untagged', 'The One', 'metal/One/b/1.mp3', undefined, 'Other'),
    album('folder', 'Two', 'music/metal/Two/c/1.mp3', undefined),
    album('own name', 'Three', 'new/Jazz Club/Blues/1.mp3', undefined),
  ])
  expect(Object.fromEntries(genres)).toEqual({
    tagged: 'Ambient',
    untagged: 'Ambient',
    folder: 'Metal',
    'own name': 'Other',
  })
})

it('trusts the folder over one odd album among many that say nothing', () => {
  const silent = ['a', 'b', 'c', 'd', 'e'].map((k) =>
    album(k, 'Band', `metal/Band/${k}/1.mp3`, undefined),
  )
  const odd = album('odd', 'Band', 'metal/Band/odd/1.mp3', 'Trip-Hop')
  expect(albumGenres([...silent, odd]).get('a')).toBe('Metal')
  expect(albumGenres([...silent.slice(0, 2), odd]).get('a')).toBe('Hip-Hop & Trip-Hop')
  const unknown = ['x', 'y'].map((k, i) =>
    album(k, 'Unknown artist', `new/${k}/1.mp3`, i ? 'Pop' : undefined),
  )
  expect(albumGenres(unknown).get('x')).toBe('Other')
})

it('puts the fullest shelf first and the unsorted last', () => {
  const albums = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => album(k, k))
  const genres = new Map([
    ['a', 'Pop'],
    ['b', 'Metal'],
    ['c', 'Metal'],
  ])
  expect(byGenre(albums, genres).map((s) => [s.name, s.albums.length])).toEqual([
    ['Metal', 2],
    ['Pop', 1],
    ['Other', 3],
  ])
})
