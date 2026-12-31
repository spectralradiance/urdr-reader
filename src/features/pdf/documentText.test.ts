import { describe, expect, it } from 'vitest'
import type { PageText, TextRun } from '../../books/pdfText.ts'
import { documentText, inText, inTextView, onPages, passage, segmentFrom } from './documentText.ts'

const run = (str: string, y: number, x = 60): TextRun => ({
  str,
  x,
  y,
  w: str.length * 5,
  size: 10,
})
const page = (...runs: TextRun[]): PageText => ({ width: 600, height: 800, runs })

const US = String.fromCharCode(0x1f)
const doc = documentText(
  [
    page(
      run('THE RUNNING HEAD', 40),
      run('The weather was exceptionally beautiful that morning in the old  town, and every-', 100),
      run('one went out to the market. Then the bells rang and rang and no one could say why', 114),
      run('Journal, 2022, 1', 690),
      run('1', 770, 295),
    ),
    page(
      run('THE RUNNING HEAD', 40),
      run(
        `they did, until the ${US}re was out and the ${US}nal bell fell silent over the town hall.`,
        100,
      ),
      run('Journal, 2022, 2', 690),
      run('2', 770, 295),
    ),
    page(
      run('THE RUNNING HEAD', 40),
      run('The fire was final.', 100),
      run('Journal, 2022, 3', 690),
      run('3', 770, 295),
    ),
  ],
  'en',
)

/** What a part of the tidied text is on the pages. */
const shown = (block: number, start: number, end: number) =>
  onPages(doc, block, start, end).map((p) =>
    doc.pages[p.page].runs[p.run].str.slice(p.start, p.end),
  )

describe('documentText', () => {
  it('leaves out running heads and footers, and joins lines and pages', () => {
    expect(doc.blocks).toHaveLength(2)
    expect(doc.blocks[0].text).toContain('and everyone went out')
    expect(doc.blocks[0].text).toContain('say why they did, until the fire was out')
    expect(doc.segments[1].text).toMatch(/^Then the bells .* town hall\.$/)
  })

  it('finds words on the pages: broken over lines, after spaces, and with ligatures', () => {
    const find = (word: string) => {
      const at = doc.blocks[0].text.indexOf(word)
      return shown(0, at, at + word.length)
    }
    expect(find('everyone')).toEqual(['every', 'one'])
    expect(find('town, and')).toEqual(['town, and'])
    expect(find('final').join('')).toBe(`${US}nal`)
    expect(find('silent')).toEqual(['silent'])
    expect(find('why they')).toEqual(['why', 'they'])
  })
})

describe('inText', () => {
  it('comes back from the page to the same words', () => {
    const { text } = doc.blocks[0]
    for (const word of ['weather', 'town', 'market', 'silent']) {
      const at = text.indexOf(word)
      const [part] = onPages(doc, 0, at, at + word.length)
      const point = { page: part.page, run: part.run, offset: part.start }
      expect(inText(doc, point, 'start')).toEqual({ block: 0, offset: at })
    }
  })

  it('goes on from a running head to the text after it, and back from a page number', () => {
    expect(inText(doc, { page: 2, run: 0, offset: 3 }, 'start')).toEqual({ block: 1, offset: 0 })
    expect(inText(doc, { page: 2, run: 3, offset: 1 }, 'end')).toEqual({ block: 1, offset: 19 })
  })
})

describe('passage', () => {
  it('gives the text between two points, over a page break', () => {
    const found = passage(doc, { page: 0, run: 2, offset: 78 }, { page: 1, run: 1, offset: 8 })
    expect(found?.text).toBe('why they did')
  })

  it('has nothing for a page number', () => {
    expect(passage(doc, { page: 1, run: 3, offset: 0 }, { page: 1, run: 3, offset: 1 })).toBeNull()
  })
})

it('segmentFrom starts at the first sentence on screen', () => {
  expect(segmentFrom(doc, 0, 0)).toBe(0)
  expect(segmentFrom(doc, 0, 0.135)).toBe(1)
  expect(segmentFrom(doc, 1, 0)).toBe(2)
  expect(segmentFrom(doc, 2, 0.9)).toBe(-1)
})

it('inTextView gives chapters and offsets of the text view', () => {
  const outline = [0, 2].map((chapterIndex, i) => ({ title: `Part ${i}`, level: 1, chapterIndex }))
  const weather = { page: 0, run: 1, offset: 4 }
  expect(inTextView(doc.pages, outline, weather, { ...weather, offset: 11 })).toMatchObject({
    chapterIndex: 0,
    start: { block: 0, offset: 4 },
    end: { block: 0, offset: 11 },
  })
})
