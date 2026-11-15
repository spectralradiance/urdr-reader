import { describe, expect, it } from 'vitest'
import { pageAt, pageLayout } from '../features/pdf/PdfReader.tsx'
import { outlineToc, splitAuthors } from './pdf.ts'

describe('pageLayout', () => {
  it('stacks pages at one width, keeping each page’s proportions', () => {
    const { tops, heights, widths, total } = pageLayout(
      [
        [600, 800],
        [600, 800],
        [300, 400],
      ],
      600,
      1,
    )
    expect(widths).toEqual([600, 600, 300])
    expect(heights).toEqual([800, 800, 400])
    expect(tops).toEqual([16, 832, 1648])
    expect(total).toBe(1648 + 400 + 16)
  })

  it('scales with zoom', () => expect(pageLayout([[100, 200]], 500, 2).heights).toEqual([2000]))
})

it('pageAt finds the page under a line 30% down the screen', () => {
  const tops = [0, 1000, 2000, 3000]
  expect(pageAt(tops, 0, 1000)).toBe(0)
  expect(pageAt(tops, 700, 1000)).toBe(1)
  expect(pageAt(tops, 2650, 1000)).toBe(2)
  expect(pageAt(tops, 99_999, 1000)).toBe(3)
})

it('splitAuthors splits on and, ampersands and semicolons', () => {
  expect(splitAuthors('Jon Kabat-Zinn')).toEqual(['Jon Kabat-Zinn'])
  expect(splitAuthors('Matt Pharr; Wenzel Jakob and Greg Humphreys')).toEqual([
    'Matt Pharr',
    'Wenzel Jakob',
    'Greg Humphreys',
  ])
  expect(splitAuthors('')).toEqual([])
})

const ref = (n: number) => ({ num: n, gen: 0 })

it('outlineToc turns nested bookmarks into page-indexed entries, skipping broken ones', async () => {
  const doc = {
    getOutline: async () => [
      {
        title: 'Part  One',
        dest: 'part1',
        items: [{ title: 'Chapter 1', dest: [ref(5)], items: [] }],
      },
      { title: 'Broken', dest: 'missing', items: [] },
      { title: 'Index', dest: [41], items: [] },
    ],
    getDestination: async (name: string) => (name === 'part1' ? [ref(2)] : null),
    getPageIndex: async (r: { num: number }) => r.num,
  }
  expect(await outlineToc(doc as unknown as Parameters<typeof outlineToc>[0])).toEqual([
    { title: 'Part One', level: 1, chapterIndex: 2 },
    { title: 'Chapter 1', level: 2, chapterIndex: 5 },
    { title: 'Index', level: 1, chapterIndex: 41 },
  ])
})
