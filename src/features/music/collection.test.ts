import { describe, expect, it } from 'vitest'
import { clock, searchTracks, toAlbums, topFolders, trackUrl } from './collection.ts'
import type { Track } from './types.ts'

const track = (path: string, more: Partial<Track> = {}): Track => ({
  path,
  title: path,
  artist: 'A',
  album: 'Album',
  size: 1,
  mtime: 1,
  ...more,
})

describe('toAlbums', () => {
  it('joins the discs of an album and puts the songs in order', () => {
    const albums = toAlbums([
      track('m/X/CD2/01.mp3', { disc: 2, track: 1 }),
      track('m/X/CD1/02.mp3', { disc: 1, track: 2 }),
      track('m/X/CD1/01.mp3', { disc: 1, track: 1 }),
    ])
    expect(albums).toHaveLength(1)
    expect(albums[0].tracks.map((t) => t.path)).toEqual([
      'm/X/CD1/01.mp3',
      'm/X/CD1/02.mp3',
      'm/X/CD2/01.mp3',
    ])
  })

  it('joins discs that only the album’s name tells apart', () => {
    const albums = toAlbums([
      track('m/X/cd2/01.mp3', { album: 'Night (cd2)', track: 1 }),
      track('m/X/cd1/01.mp3', { album: 'Night  (cd1)', track: 1 }),
    ])
    expect(albums.map((a) => [a.title, a.tracks.map((t) => t.path)])).toEqual([
      ['Night', ['m/X/cd1/01.mp3', 'm/X/cd2/01.mp3']],
    ])
  })

  it('keeps two copies apart and a compilation whole', () => {
    const albums = toAlbums([
      track('a/X/1.mp3'),
      track('b/X/1.mp3'),
      track('c/1.mp3', { artist: 'One', album: 'Mix' }),
      track('c/2.mp3', { artist: 'Two', album: 'Mix' }),
    ])
    expect(albums.map((a) => [a.title, a.artist])).toEqual([
      ['Album', 'A'],
      ['Album', 'A'],
      ['Mix', 'Various artists'],
    ])
  })
})

describe('finding songs', () => {
  it('looks past accents and across fields', () => {
    const songs = [track('1', { title: 'Hyperballad', artist: 'Björk' }), track('2')]
    expect(searchTracks(songs, 'bjork hyper')).toEqual([songs[0]])
    expect(searchTracks(songs, ' ')).toHaveLength(2)
  })

  it('offers the folders under a single outer one', () => {
    expect(topFolders([track('m/rock/a.mp3'), track('m/folk/b/c.mp3')])).toEqual([
      'm/folk/',
      'm/rock/',
    ])
    expect(topFolders([track('a.mp3'), track('x/b.mp3')])).toEqual(['x/'])
  })

  it('makes addresses safe for odd names', () => {
    expect(trackUrl(track('a/What? #1.mp3'))).toBe('/music/file/a/What%3F%20%231.mp3')
  })
})

it('writes lengths as a clock does', () => {
  expect([clock(5), clock(65), clock(3725)]).toEqual(['0:05', '1:05', '1:02:05'])
})
