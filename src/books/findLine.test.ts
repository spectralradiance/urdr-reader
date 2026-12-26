import { describe, expect, it } from 'vitest'
import { chapterText, findLine } from './findLine.ts'

const book = [
  chapterText(0, 'One', [
    'The Harbour',
    'The heart of the town was small; its art, though, was “great” — or so they said.',
    'Nobody asked the gulls. They had been there longest, and knew it.',
  ]),
  chapterText(1, 'Two', ['A café by the sea wall.', 'Nobody asked the gulls.']),
]

describe('finding a line in a book', () => {
  it('ignores case, punctuation and line breaks, and gives the exact place', () => {
    const { hits, partial } = findLine(book, 'its ART though\nwas great')
    expect(partial).toBe(false)
    expect(hits).toHaveLength(1)
    const [h] = hits
    expect(h).toMatchObject({ chapterIndex: 0, chapterTitle: 'One', start: { block: 1 } })
    const text = book[0]!.blocks[1]!
    expect(text.slice(h!.start.offset, h!.end.offset)).toBe('its art, though, was “great”')
  })

  it('finds every place, but not the middle of a word', () => {
    expect(findLine(book, 'Nobody asked the gulls').hits.map((h) => h.chapterIndex)).toEqual([0, 1])
    // "art" is in "heart" too.
    expect(findLine(book, 'art').hits).toHaveLength(1)
  })

  it('ignores accents', () => {
    const [h] = findLine(book, 'a cafe').hits
    expect(h).toMatchObject({ match: 'A café', start: { offset: 0 }, end: { offset: 6 } })
  })

  it('runs across paragraphs', () => {
    const [h] = findLine(book, 'or so they said. Nobody asked the gulls').hits
    expect(h).toMatchObject({ start: { block: 1 }, end: { block: 2, offset: 23 } })
  })

  it('knows a line of verse begins a word', () => {
    // As text, `slow tide<br>Come in` is "slow tideCome in".
    const verse = [chapterText(0, 'Song', ['slow tideCome in'], [new Set([9])])]
    expect(findLine(verse, 'come in').hits).toMatchObject([
      { before: 'slow tide ', match: 'Come in', start: { offset: 9 } },
    ])
    expect(findLine(verse, 'tide come').hits).toMatchObject([{ match: 'tide Come' }])
  })

  it('sees past verse numbers between the words', () => {
    const verse = [chapterText(0, 'Song', ['12 Come in, slow tide,', '13 and carry us home.'])]
    const { hits, partial } = findLine(verse, 'Come in, slow tide, and carry us home')
    expect(partial).toBe(false)
    expect(hits).toMatchObject([{ start: { block: 0, offset: 3 }, end: { block: 1, offset: 21 } }])
  })

  it('allows for words left out', () => {
    const { hits, partial } = findLine(book, 'heart of the town … Nobody asked the gulls')
    expect(partial).toBe(false)
    expect(hits[0]).toMatchObject({ start: { block: 1 }, end: { block: 2 } })
  })

  it('settles for the longest sentence it can find, and says so', () => {
    const { hits, partial } = findLine(book, 'Another wording. They had been there longest!')
    expect(partial).toBe(true)
    expect(hits[0]?.match).toBe('They had been there longest,')
  })

  it('finds nothing where there’s nothing', () => {
    expect(findLine(book, 'entirely other words here').hits).toEqual([])
    expect(findLine(book, '…').hits).toEqual([])
  })
})
