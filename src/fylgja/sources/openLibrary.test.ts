import { describe, expect, it } from 'vitest'
import { createOpenLibrary, englishTitle, toDetails, type OpenLibraryDoc } from './openLibrary.ts'
import { mockFetch, testFetcher, urlOf } from './testing.ts'

const doc: OpenLibraryDoc = {
  key: '/works/OL893414W',
  title: 'Dune',
  author_name: ['Frank Herbert'],
  author_key: ['OL79034A'],
  first_publish_year: 1965,
  cover_i: 11481354,
  subject: ['Science fiction', 'nyt:mass-market-monthly=2021-11-07', 'Ecology', 'Science fiction'],
}

const respond = (docs: OpenLibraryDoc[]) => () => Response.json({ numFound: docs.length, docs })
const provider = () => createOpenLibrary(testFetcher().getJson)

describe('Open Library', () => {
  it('maps a work into the shared shape', () => {
    expect(toDetails(doc)).toEqual({
      sourceId: 'OL893414W',
      type: 'book',
      title: 'Dune',
      year: 1965,
      coverUrl: 'https://covers.openlibrary.org/b/id/11481354-M.jpg',
      byline: 'Frank Herbert',
      externalIds: { openLibrary: 'OL893414W' },
      credits: [
        { name: 'Frank Herbert', role: 'author', externalIds: { openLibrary: 'OL79034A' } },
      ],
      subjects: ['Science fiction', 'Ecology'],
    })
  })

  it('leaves out covers and authors the source lacks', () => {
    const bare = toDetails({ key: '/works/OL1W', title: 'Anonymous', cover_i: -1 })
    expect(bare.coverUrl).toBeUndefined()
    expect(bare.credits).toEqual([])
  })

  it('searches works only', async () => {
    const fetch = mockFetch(respond([doc, { key: '/authors/OL79034A', title: 'not a work' }]))
    const results = await provider().search('dune')
    expect(results.map((r) => r.sourceId)).toEqual(['OL893414W'])
    const url = urlOf(fetch)
    expect(url.origin + url.pathname).toBe('https://openlibrary.org/search.json')
    expect(url.searchParams.get('q')).toBe('dune')
  })

  it('looks along a shelf, without the children’s books', async () => {
    const fetch = mockFetch(
      respond([doc, { ...doc, key: '/works/OL2W', subject: ['Water, juvenile literature'] }]),
    )
    const found = await provider().underSubject('Deep "time"')
    expect(found.map((r) => [r.sourceId, r.subjects[0]])).toEqual([
      ['OL893414W', 'Science fiction'],
    ])
    expect(urlOf(fetch).searchParams.get('q')).toBe('subject:"Deep  time " language:eng')
  })

  it('goes by the English title of a translated book', () => {
    const title = (own: string, edition: string, query: string, language = ['eng']) =>
      englishTitle(
        { key: 'k', title: own, editions: { docs: [{ title: edition, language }] } },
        query,
      )
    const trees = 'Das geheime Leben der Bäume'
    expect(title(trees, 'The Hidden Life Of Trees', 'hidden life of trees')).toBe(
      'The Hidden Life Of Trees',
    )
    expect(title(trees, 'The Hidden Life Of Trees', 'wohlleben')).toBe('The Hidden Life Of Trees')
    expect(title('Sein und Zeit', 'Being and time.', 'being and time')).toBe('Being and time')
    expect(title('Le petit prince', 'El Principito / The Little Prince', 'the little prince')).toBe(
      'The Little Prince',
    )
    expect(title('Преступление и наказание', 'Crime and Punishment', 'dostoevsky')).toBe(
      'Crime and Punishment',
    )
    const wolf = {
      key: 'k',
      title: 'Der Steppenwolf',
      author_name: ['Hermann Hesse'],
      editions: { docs: [{ title: 'Steppenwolf / by Hermann Hesse', language: ['eng'] }] },
    }
    expect(englishTitle(wolf, 'hermann hesse')).toBe('Steppenwolf')
    // No English edition, or a title that's already English.
    expect(title(trees, 'Tajemný život stromů', 'trees', ['cze'])).toBe(trees)
    expect(englishTitle({ key: 'k', title: trees }, 'trees')).toBe(trees)
    expect(title('The stranger', 'stranger.', 'the stranger')).toBe('The stranger')
    expect(title('Children of Dune', 'Children of Dune (Book 3)', 'dune')).toBe('Children of Dune')
    expect(title('Crime and Punishment Notes', 'CliffsNotes', 'crime and punishment')).toBe(
      'Crime and Punishment Notes',
    )
  })

  it('looks up one work by its key', async () => {
    const fetch = mockFetch(respond([doc]))
    const ol = provider()
    expect((await ol.getDetails('OL893414W')).title).toBe('Dune')
    expect(urlOf(fetch).searchParams.get('q')).toBe('key:/works/OL893414W')
    await expect(ol.getDetails('OL1A OR x')).rejects.toThrow(/Not an Open Library/)
  })

  it('reports a failed request', async () => {
    mockFetch(() => new Response('', { status: 500 }))
    await expect(provider().search('dune')).rejects.toThrow('answered 500')
  })
})
