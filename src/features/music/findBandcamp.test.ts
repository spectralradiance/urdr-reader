import { describe, expect, it } from 'vitest'
import type { GetJson } from '../../fylgja/sources/http.ts'
import { bandcampLinks, findBandcamp, slug } from './findBandcamp.ts'

const link = (resource: string, ended = false) => ({ ended, url: { resource } })

/** MusicBrainz with one album, and Bandcamp with these pages (address to album name). */
function world(
  links: { album?: string[]; artist?: string[] },
  pages: Record<string, string>,
  refused: string[] = [],
) {
  const asked: string[] = []
  const ask = (async (url: string) => {
    const { pathname } = new URL(url)
    if (pathname.endsWith('/release-group/'))
      return {
        'release-groups': [
          {
            id: 'g',
            title: 'The Mantle',
            'artist-credit': [{ name: 'Agalloch', artist: { id: 'a', name: 'Agalloch' } }],
          },
        ],
      }
    if (pathname.endsWith('/release'))
      return { releases: [{ relations: (links.album ?? []).map((l) => link(l)) }] }
    return { relations: (links.artist ?? []).map((l) => link(l)) }
  }) as GetJson
  const lookUp = async (url: string) => {
    asked.push(url)
    if (!pages[url]) throw new Error('404')
    const release = { id: 'album/1', title: pages[url], artist: 'Agalloch', url }
    return refused.includes(url) ? { ...release, embeds: false as const } : release
  }
  const find = (wanted = 'The Mantle', artist = 'Agalloch') =>
    findBandcamp({ title: wanted, artist }, undefined, ask, lookUp)
  return { find, asked }
}

describe('finding an album on Bandcamp', () => {
  it('takes the page MusicBrainz knows, trying another when one is gone', async () => {
    const { find } = world(
      { album: ['https://old.bandcamp.com/album/mantle', 'https://new.bandcamp.com/album/mantle'] },
      { 'https://new.bandcamp.com/album/mantle': 'The Mantle (Remastered)' },
    )
    expect((await find())?.url).toBe('https://new.bandcamp.com/album/mantle')
  })

  it('otherwise looks on the artist’s own pages', async () => {
    const page = 'https://agallochband.bandcamp.com/album/the-mantle'
    const { find } = world(
      { artist: ['https://agallochband.bandcamp.com/'] },
      { [page]: 'The Mantle' },
    )
    expect((await find())?.url).toBe(page)
  })

  it('first looks where it would usually be, for the same artist', async () => {
    const page = 'https://agalloch.bandcamp.com/album/the-mantle'
    const { find, asked } = world(
      { album: ['https://x.bandcamp.com/album/y'] },
      { [page]: 'The Mantle' },
    )
    expect((await find())?.url).toBe(page)
    expect(asked).toEqual([page])

    // Somebody else's page there, which MusicBrainz doesn't have the album at either.
    const other = async (url: string) => ({
      id: 'album/2',
      title: 'Mantle',
      artist: 'Cover Band',
      url,
    })
    const none = (async () => ({})) as GetJson
    const wanted = { title: 'Mantle', artist: 'Agalloch' }
    expect(await findBandcamp(wanted, undefined, none, other)).toBeNull()
  })

  it('prefers a copy that can be played here, but says where the other one is', async () => {
    const own = 'https://agalloch.bandcamp.com/album/the-mantle'
    const label = 'https://label.bandcamp.com/album/the-mantle'
    const { find } = world({ album: [label] }, { [own]: 'The Mantle', [label]: 'The Mantle' }, [
      own,
    ])
    expect((await find())?.url).toBe(label)
    const only = world({}, { [own]: 'The Mantle' }, [own])
    expect(await only.find()).toMatchObject({ url: own, embeds: false })
  })

  it('never takes another album', async () => {
    const page = 'https://agalloch.bandcamp.com/album/the-mantle'
    expect(await world({ album: [page] }, { [page]: 'Pale Folklore' }).find()).toBeNull()
    const { find, asked } = world({ album: [page] }, { [page]: 'The Mantle' })
    expect(await find('The Mantle', 'Someone Else')).toBeNull()
    expect(await find('Pale Folklore')).toBeNull()
    // Only where each would usually be.
    expect(asked).toEqual([
      'https://someoneelse.bandcamp.com/album/the-mantle',
      'https://agalloch.bandcamp.com/album/pale-folklore',
    ])
  })
})

it('keeps only Bandcamp links that still hold', () => {
  const relations = [
    link('https://a.bandcamp.com/album/b'),
    link('https://a.bandcamp.com/album/b'),
    link('https://gone.bandcamp.com/album/b', true),
    link('https://notbandcamp.com/album/b'),
    link('https://a.bandcamp.com/track/c'),
    link('nonsense'),
  ]
  expect(bandcampLinks([{ relations }, {}], 'album')).toEqual(['https://a.bandcamp.com/album/b'])
  expect(bandcampLinks([{ relations }], 'artist')).toEqual(['https://a.bandcamp.com'])
})

it('writes names as Bandcamp’s addresses do', () => {
  expect(slug('Marrow of the Spirit')).toBe('marrow-of-the-spirit')
  expect(slug('Ashes Against the Grain (2016)')).toBe('ashes-against-the-grain-2016')
  expect(slug('Don’t Break the Öath!')).toBe('dont-break-the-oath')
  expect(slug('Гой, Роде, Гой!')).toBe('')
})
