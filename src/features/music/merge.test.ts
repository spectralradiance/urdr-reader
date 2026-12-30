import { expect, it } from 'vitest'
import type { Album } from './collection.ts'
import { mergeAlbums, type KeptAlbum } from './merge.ts'
import type { Track } from './types.ts'

const album = (artist: string, title: string, key = title): Album => ({
  key,
  title,
  artist,
  tracks: [{ path: `${key}/1.mp3`, artist, album: title } as Track],
})
const kept = (artist: string, title: string): KeptAlbum => ({
  id: title,
  artist,
  title,
  liked: false,
  tags: [],
})
const merged = (a: Album[], k: KeptAlbum[]) =>
  mergeAlbums(a, k).map((e) => [e.artist, e.title, e.tracks.length, e.kept?.id])

it('shows an album in both places once, however its files write it', () => {
  expect(
    merged(
      [
        album('The Band', 'First Light [Special Edition] Disc 1'),
        album('Múm', 'Long March: The First Record'),
        album('X', 'Tokyo-(cat01)-cd'),
      ],
      [kept('Band', 'First Light'), kept('mum', 'A Long March'), kept('X', 'Tokyo')],
    ),
  ).toEqual([
    ['The Band', 'First Light [Special Edition] Disc 1', 1, 'First Light'],
    ['Múm', 'Long March: The First Record', 1, 'A Long March'],
    ['X', 'Tokyo-(cat01)-cd', 1, 'Tokyo'],
  ])
})

it('adds what isn’t in the folder, under the folder’s spelling of the artist', () => {
  expect(merged([album('Clark', 'One')], [kept('CLARK', 'Two'), kept('Clark', 'Three')])).toEqual([
    ['Clark', 'One', 1, undefined],
    ['Clark', 'Three', 0, 'Three'],
    ['Clark', 'Two', 0, 'Two'],
  ])
})

it('marks every copy, and keeps names of nothing but signs apart', () => {
  expect(
    merged(
      [album('A', 'Same', 'x'), album('A', 'Same', 'y'), album('A', '( )'), album('A', '???')],
      [kept('A', 'Same'), kept('A', '( )')],
    ).filter((e) => e[3]),
  ).toEqual([
    ['A', '( )', 1, '( )'],
    ['A', 'Same', 1, 'Same'],
    ['A', 'Same', 1, 'Same'],
  ])
})

it('doesn’t take one volume of a series for another', () => {
  expect(
    merged([album('A', 'Tales: North')], [kept('A', 'Tales: South')]).map((e) => e[2]),
  ).toEqual([1, 0])
})

it('goes by the folder when the songs name someone else', () => {
  const byPerson = album('Jo Smith', 'Pale Dot', 'ambient/The Flash/Pale Dot')
  expect(merged([byPerson], [kept('The Flash', 'Pale Dot: A Tribute')])).toHaveLength(1)
})

it('knows a name in Cyrillic letters and in Latin ones as the same', () => {
  expect(merged([album('Аркона', 'Слово')], [kept('Arkona', 'Slovo')])).toEqual([
    ['Аркона', 'Слово', 1, 'Slovo'],
  ])
})
