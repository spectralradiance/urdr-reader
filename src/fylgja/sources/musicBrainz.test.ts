import { describe, expect, it } from 'vitest'
import { createMusicBrainz, rankAlbums, toDetails, type MbReleaseGroup } from './musicBrainz.ts'
import { mockFetch, testFetcher, urlOf } from './testing.ts'

const RADIOHEAD = 'a74b1b7f-71a5-4011-9441-d0b5e4122711'
const OK_COMPUTER = 'b1392450-e666-3926-a536-22c65f834433'

const okComputer: MbReleaseGroup = {
  id: OK_COMPUTER,
  title: 'OK Computer',
  'first-release-date': '1997-05-21',
  'primary-type': 'Album',
  'secondary-types': [],
  'artist-credit': [
    { name: 'Radiohead', joinphrase: '', artist: { id: RADIOHEAD, name: 'Radiohead' } },
  ],
  genres: [
    { name: 'alternative rock', count: 28 },
    { name: 'art rock', count: 15 },
  ],
  tags: [
    { name: 'alternative rock', count: 28 },
    { name: 'i own this', count: 1 },
    { name: 'atmospheric', count: 4 },
  ],
}

const group = (id: string, type: string, score: number, secondary: string[] = []) => ({
  id,
  title: id,
  'primary-type': type,
  'secondary-types': secondary,
  score,
})

const provider = () => createMusicBrainz(testFetcher().getJson)

describe('MusicBrainz', () => {
  it('maps a release group into the shared shape', () => {
    expect(toDetails(okComputer)).toEqual({
      sourceId: OK_COMPUTER,
      type: 'album',
      title: 'OK Computer',
      year: 1997,
      coverUrl: `https://coverartarchive.org/release-group/${OK_COMPUTER}/front-250`,
      byline: 'Radiohead',
      externalIds: { musicBrainz: OK_COMPUTER },
      credits: [{ name: 'Radiohead', role: 'artist', externalIds: { musicBrainz: RADIOHEAD } }],
      // Genres first; free-text tags only when more than one person added them.
      subjects: ['alternative rock', 'art rock', 'atmospheric'],
    })
  })

  it('joins credits the way MusicBrainz writes them, and credits each artist once', () => {
    const duet = toDetails({
      id: OK_COMPUTER,
      title: 'Duets',
      'artist-credit': [
        { name: 'A', joinphrase: ' & ', artist: { id: '1', name: 'A' } },
        { name: 'B', joinphrase: ' feat. ', artist: { id: '2', name: 'B' } },
        { name: 'A again', artist: { id: '1', name: 'A' } },
      ],
    })
    expect(duet.byline).toBe('A & B feat. A again')
    expect(duet.credits.map((c) => c.name)).toEqual(['A', 'B'])
    expect(duet.year).toBeUndefined()
  })

  it('keeps albums and EPs, plain albums first at equal scores', () => {
    const ranked = rankAlbums([
      group('single', 'Single', 100),
      group('live', 'Album', 100, ['Live']),
      group('ep', 'EP', 100),
      group('album', 'Album', 100),
      group('weaker', 'Album', 80),
    ])
    expect(ranked.map((g) => g.id)).toEqual(['album', 'ep', 'live', 'weaker'])
  })

  it('labels anything but a plain album in search results', async () => {
    mockFetch(() =>
      Response.json({
        'release-groups': [okComputer, { ...okComputer, id: 'x', 'secondary-types': ['Live'] }],
      }),
    )
    const [plain, live] = await provider().search('ok computer')
    expect(plain?.byline).toBe('Radiohead')
    expect(live?.byline).toBe('Radiohead · Album + Live')
  })

  it('sends the words as a plain dismax query', async () => {
    const fetch = mockFetch(() => Response.json({ 'release-groups': [] }))
    await provider().search('  AC/DC: Back in Black ')
    const url = urlOf(fetch)
    expect(url.pathname).toBe('/ws/2/release-group/')
    expect(url.searchParams.get('query')).toBe('AC/DC: Back in Black')
    expect(url.searchParams.get('dismax')).toBe('true')
  })

  it('looks up a release group with credits, genres and tags', async () => {
    const fetch = mockFetch(() => Response.json(okComputer))
    const mb = provider()
    expect((await mb.getDetails(OK_COMPUTER)).title).toBe('OK Computer')
    expect(urlOf(fetch).searchParams.get('inc')).toBe('artist-credits genres tags')
    await expect(mb.getDetails('../artist')).rejects.toThrow(/Not a MusicBrainz ID/)
  })
})
