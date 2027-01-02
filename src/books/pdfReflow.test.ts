import { describe, expect, it } from 'vitest'
import { buildReflow, spotInView } from './pdfReflow.ts'
import type { Block } from './pdfText.ts'

const para = (page: number, words = 50, text = 'word'): Block => ({
  kind: 'p',
  text: Array.from({ length: words }, () => text).join(' '),
  page,
})

describe('buildReflow', () => {
  it('splits at bookmarks and maps every page to its chapter and block', () => {
    const blocks: Block[] = [
      { kind: 'h2', text: 'Title Page', page: 0 },
      para(1),
      para(1),
      { kind: 'h2', text: 'One', page: 2 },
      para(2),
      para(3),
      { kind: 'h2', text: 'Two', page: 4 },
      para(4),
    ]
    const outline = [
      { title: 'One', level: 1, chapterIndex: 2 },
      { title: 'Two', level: 1, chapterIndex: 4 },
      { title: 'Two, part a', level: 2, chapterIndex: 4 },
    ]
    const built = buildReflow(blocks, outline, 5)
    expect(built.chapters.map((c) => c.title)).toEqual(['Front matter', 'One', 'Two'])
    expect(built.pages).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 2],
      [2, 0],
    ])
    expect(built.anchors['page-4']).toBe(1)
    expect(built.chapters[1].html).toContain('<h2 id="page-3" data-page="2">One</h2>')
    expect(built.toc[2]).toEqual({
      title: 'Two, part a',
      level: 2,
      chapterIndex: 2,
      anchor: 'page-5',
    })
  })

  it('escapes text and keeps verse line breaks', () => {
    const built = buildReflow(
      [{ kind: 'p', text: 'Fish & <chips>\nsecond line', verse: true, page: 0 }],
      [],
      1,
    )
    expect(built.chapters[0].html).toContain('Fish &amp; &lt;chips&gt;<br>second line')
    expect(built.chapters[0].title).toBe('Page 1')
  })

  it('without bookmarks, splits long text into parts by length', () => {
    const blocks = Array.from({ length: 300 }, (_, i) => para(Math.floor(i / 3), 100))
    const built = buildReflow(blocks, [], 100)
    expect(built.chapters.length).toBeGreaterThan(3)
    expect(Math.max(...built.chapters.map((c) => c.words))).toBeLessThanOrEqual(12_000)
    expect(built.chapters[0].title).toMatch(/^Pages 1–/)
  })

  it('uses deeper bookmarks when the top level makes chapters too long', () => {
    const blocks = Array.from({ length: 90 }, (_, i) => para(i, 300))
    const outline = [0, 30, 60].flatMap((p, part) => [
      { title: `Part ${part + 1}`, level: 1, chapterIndex: p },
      ...Array.from({ length: 10 }, (_, c) => ({
        title: `Canto ${c + 1}`,
        level: 2,
        chapterIndex: p + c * 3,
      })),
    ])
    const built = buildReflow(blocks, outline, 90)
    expect(built.chapters).toHaveLength(30)
    expect(built.chapters[1].title).toBe('Canto 2')
  })
})

it('finds a bookmark again in the other view of a PDF', () => {
  const pages: [number, number][] = [
    [0, 0],
    [0, 6],
    [1, 0],
  ]
  const at = (chapterIndex: number, block = 0) => ({ chapterIndex, block, offset: 0 })
  expect(spotInView(at(1), pages, 'reflow')).toEqual(at(0, 6))
  expect(spotInView(at(0, 9), pages, 'page')).toEqual(at(1))
  expect(spotInView(at(1, 3), pages, 'page')).toEqual(at(2))
  for (const page of [0, 1, 2])
    expect(spotInView(spotInView(at(page), pages, 'reflow'), pages, 'page')).toEqual(at(page))
})
