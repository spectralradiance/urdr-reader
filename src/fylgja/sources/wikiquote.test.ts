import { parseHTML } from 'linkedom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, testFetcher, urlOf } from './testing.ts'
import { createWikiquote, pickQuotes, readPage, standingOf } from './wikiquote.ts'

afterEach(() => vi.restoreAllMocks())

const heading = (level: number, text: string) =>
  `<div class="mw-heading mw-heading${level}"><h${level}>${text}</h${level}></div>`
const parse = (html: string) => parseHTML(`<html><body>${html}</body></html>`).document
const read = (html: string, page = 'Ada Marsh', person = true) =>
  readPage(parse(html).body, page, person)

const PAGE = `
  <p>An introduction, which isn’t a quote.</p>
  ${heading(2, 'Quotes')}
  <figure><figcaption>A line under a picture, repeated below.</figcaption></figure>
  <ul><li>Rivers keep <b>their own</b> time.<br>So do we.<sup class="reference">[1]</sup>
    <ul><li>Letter to a friend (1901)</li></ul></li></ul>
  ${heading(3, '<i>The Salt Road</i> (1910)')}
  <ul><li>Every road ends in water.<ul><li>Chapter 3</li></ul></li></ul>
  ${heading(2, 'Misattributed')}
  <ul><li>Never trust a dry map, they say.<ul><li>By someone else</li></ul></li></ul>
  ${heading(2, 'Quotes about Marsh')}
  <ul><li>She walked further than anyone.<ul><li><a>Bo Lind</a>, Memoirs (1930)</li></ul></li></ul>
  ${heading(2, 'External links')}
  <ul><li>A link to somewhere else entirely</li></ul>`

describe('reading a Wikiquote page', () => {
  it('takes the quotes, their sources and the headings they’re under', () => {
    const found = read(PAGE)
    expect(found.map((q) => q.text)).toEqual([
      'Rivers keep their own time.\nSo do we.',
      'Every road ends in water.',
      'Never trust a dry map, they say.',
      'She walked further than anyone.',
    ])
    expect(found[0]).toMatchObject({
      source: 'Letter to a friend (1901)',
      headings: [],
      speaker: 'Ada Marsh',
      standing: 'sourced',
      url: 'https://en.wikiquote.org/wiki/Ada_Marsh',
    })
    expect(found[1]).toMatchObject({ headings: ['The Salt Road (1910)'], source: 'Chapter 3' })
  })

  it('joins a verse set out over several lists', () => {
    expect(
      read(
        '<ul><li>Come in, tide.</li></ul><dl><dd>Come in.</dd><dd>Go out.</dd></dl>' +
          '<ul><li><ul><li>Harbour Song</li></ul></li></ul><ul><li>Another thing entirely.</li></ul>',
      ),
    ).toMatchObject([
      { text: 'Come in, tide.\nCome in.\nGo out.', source: 'Harbour Song' },
      { text: 'Another thing entirely.' },
    ])
  })

  it('says which aren’t theirs', () => {
    const [, , wrong, about] = read(PAGE)
    expect(wrong!.standing).toBe('misattributed')
    expect(about).toMatchObject({ standing: 'about', speaker: 'Bo Lind' })
    expect(standingOf('Disputed')).toBe('disputed')
    expect(standingOf('Attributed')).toBe('attributed')
    expect(standingOf('A Book About Nothing (1950)')).toBe('sourced')
  })

  it('puts a translation first, with the original beside it', () => {
    const [q] = read(
      '<ul><li>Πάντα ῥεῖ ὡς ποταμός.<ul><li>All things flow like a river.</li><li>Book I, 5</li></ul></li></ul>',
      'Old Songs',
      false,
    )
    expect(q).toMatchObject({
      text: 'All things flow like a river.',
      original: 'Πάντα ῥεῖ ὡς ποταμός.',
      source: 'Book I, 5',
    })
    expect(q!.speaker).toBeUndefined()
  })

  it('knows another language in the same alphabet, wherever its source is', () => {
    const [flat, nested, after] = read(`
      <ul><li><i>Flumen quidem suum tempus servat.</i>
        <ul><li>The river keeps its own time.</li><li>Lines 7–8 (tr. B. Lind)</li></ul></li></ul>
      <ul><li><i>Omnis via in aqua desinit.</i>
        <ul><li>All of the roads end in water.<ul><li>Prose IV, line 2</li></ul></li></ul></li></ul>
      <ul><li><i>Nihil in arena manet.</i>
        <ul><li>Book II, line 3</li><li>There is nothing that stays in the sand.</li></ul></li></ul>`)
    expect(flat).toMatchObject({
      text: 'The river keeps its own time.',
      original: 'Flumen quidem suum tempus servat.',
      source: 'Lines 7–8 (tr. B. Lind)',
    })
    expect(nested).toMatchObject({
      text: 'All of the roads end in water.',
      source: 'Prose IV, line 2',
    })
    expect(after).toMatchObject({
      text: 'There is nothing that stays in the sand.',
      source: 'Book II, line 3',
    })
  })

  it('leaves English as it is, with a note beneath it', () => {
    const [q] = read(
      '<ul><li>Salt, sand, slow water.<ul><li>This is the line that they put on her grave.</li></ul></li></ul>',
    )
    expect(q).toMatchObject({ text: 'Salt, sand, slow water.' })
    expect(q!.original).toBeUndefined()
  })
})

it('knows a name from a title on a page about a subject', () => {
  const speakers = (source: string) =>
    read(`<ul><li>Some words on it.<ul><li>${source}</li></ul></li></ul>`, 'Water', false)[0]!
      .speaker
  expect(speakers('<a>Bo de Lind</a>, <i><a>Memoirs</a></i> (1930)')).toBe('Bo de Lind')
  expect(speakers('<a>Plato</a>, Laws')).toBe('Plato')
  expect(speakers('<i><a>Harbour Songs</a></i>, 1930')).toBeUndefined()
  expect(speakers('<a>"Come In" is a song</a>, 1930')).toBeUndefined()
})

describe('picking what was asked for', () => {
  const texts = (q: string) => pickQuotes(read(PAGE), q).map((x) => x.text)
  it('gives a person’s own words for their name, doubtful ones last', () => {
    expect(texts('ada marsh')).toEqual([
      'Rivers keep their own time.\nSo do we.',
      'Every road ends in water.',
      'Never trust a dry map, they say.',
    ])
  })
  it('gives what’s under a title', () => {
    expect(texts('Salt Road')).toEqual(['Every road ends in water.'])
    expect(texts('The Salt Road')).toEqual(['Every road ends in water.'])
  })
  it('puts a film after the person of the same name', () => {
    const film = read('<ul><li>Roll the cameras.</li></ul>', 'Marsh (film)', false)
    expect(pickQuotes([...film, ...read(PAGE)], 'Marsh').at(-1)!.text).toBe('Roll the cameras.')
  })
  it('finds words, in or out of order', () => {
    expect(texts('ends in water')).toEqual(['Every road ends in water.'])
    expect(texts('marsh water road')).toEqual(['Every road ends in water.'])
    expect(texts('ends in fire')).toEqual([])
    expect(texts('…')).toEqual([])
  })
})

it('searches, then reads all the pages found in one request', async () => {
  const fetch = mockFetch(
    () =>
      Response.json({
        query: {
          pages: [
            { title: 'Water', index: 2, categories: [{ title: 'Category:Nature' }] },
            { title: 'Ada Marsh', index: 1, categories: [{ title: 'Category:1870 births' }] },
            { title: 'May 5', index: 3 },
          ],
        },
      }),
    () =>
      Response.json({
        parse: {
          // The first page closes a division it never opened.
          text: `<div><div class="urdr-page-0"></div>${PAGE}</div><div class="urdr-page-1"></div>
            <ul><li>The marsh of Ada is deep.<ul><li><a>Bo Lind</a>, 1931</li></ul></li></ul></div>`,
        },
      }),
  )
  const found = await createWikiquote(testFetcher().getJson, parse).find(' Ada Marsh ')
  expect(found[0]).toMatchObject({ speaker: 'Ada Marsh', page: 'Ada Marsh' })
  expect(found.at(-1)).toMatchObject({ speaker: 'Bo Lind', page: 'Water' })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(urlOf(fetch).searchParams.get('gsrsearch')).toBe('Ada Marsh')
  const asked = urlOf(fetch, 1).searchParams.get('text')
  expect(asked).toMatch(/\{\{:Ada Marsh\}\}[^]*\{\{:Water\}\}/)
  expect(asked).not.toContain('May 5')
})

it('finds nothing where Wikiquote has nothing', async () => {
  const fetch = mockFetch(() => Response.json({ batchcomplete: true }))
  expect(await createWikiquote(testFetcher().getJson, parse).find('zzz')).toEqual([])
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('says so when Wikiquote can’t be reached', async () => {
  mockFetch(() => new Response('', { status: 500 }))
  await expect(createWikiquote(testFetcher().getJson, parse).find('anything')).rejects.toThrow(
    'Test answered 500',
  )
})
