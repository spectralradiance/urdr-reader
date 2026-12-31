import { describe, expect, it } from 'vitest'
import { analysePages, findGutter, tracePages, type PageText, type TextRun } from './pdfText.ts'

const W = 600
const H = 800
const SIZE = 10
const LEAD = 14
const charW = SIZE * 0.5

/** A run per line: [text, x, y] at body size unless a size is given. */
const run = (str: string, x: number, y: number, size = SIZE): TextRun => ({
  str,
  x,
  y,
  w: str.length * charW,
  size,
})
const page = (runs: TextRun[]): PageText => ({ width: W, height: H, runs })

/** Fill a text column: wrap `text` at `chars` per line from (x, y), first line indented. */
function column(text: string, x: number, y: number, chars = 90, indent = 20): TextRun[] {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    if ((line + ' ' + w).trim().length > chars && line) {
      lines.push(line)
      line = w
    } else line = (line + ' ' + w).trim()
  }
  if (line) lines.push(line)
  return lines.map((l, i) => run(l, i === 0 ? x + indent : x, y + i * LEAD))
}

const lorem = (n: number, end = '.') =>
  Array.from({ length: n }, (_, i) => `word${i}`).join(' ') + end

describe('analysePages', () => {
  it('builds paragraphs from indents and drops page numbers and running heads', () => {
    const pages = Array.from({ length: 5 }, (_, i) =>
      page([
        run('THE TALE OF THINGS', 220, 40),
        ...column(lorem(40), 60, 100),
        ...column(lorem(30), 60, 100 + 5 * LEAD),
        run(String(i + 1), 295, 770),
      ]),
    )
    const blocks = analysePages(pages)
    expect(blocks.every((b) => b.kind === 'p')).toBe(true)
    expect(blocks).toHaveLength(10)
    expect(blocks.some((b) => b.text.includes('TALE OF THINGS'))).toBe(false)
    expect(blocks.some((b) => /^\d+$/.test(b.text))).toBe(false)
    expect(blocks[2].page).toBe(1)
  })

  it('mends words hyphenated across lines, and keeps real hyphens', () => {
    const blocks = analysePages([
      page([
        run(
          'The weather was exceptionally beautiful that morning in the old town, and every-',
          60,
          100,
        ),
        run('one went out to the well-known market before the bells rang out.', 60, 100 + LEAD),
      ]),
    ])
    expect(blocks[0].text).toContain('everyone went')
    expect(blocks[0].text).toContain('well-known')
  })

  it('continues a paragraph over a page break', () => {
    const blocks = analysePages([
      page(column(lorem(60, ''), 60, 100)),
      page(column('and so it went on until the end.', 60, 100, 90, 0)),
    ])
    expect(blocks).toHaveLength(1)
    expect(blocks[0].text.endsWith('until the end.')).toBe(true)
  })

  it('finds headings by size, joining a heading set over two lines', () => {
    const blocks = analysePages([
      page([
        run('Chapter One', 60, 80, 20),
        run('The Beginning', 60, 104, 20),
        run('A Small Section', 60, 150, 13),
        ...column(lorem(80), 60, 180),
      ]),
    ])
    expect(blocks.slice(0, 2)).toEqual([
      { kind: 'h2', text: 'Chapter One The Beginning', page: 0 },
      { kind: 'h3', text: 'A Small Section', page: 0 },
    ])
    expect(blocks[2].kind).toBe('p')
  })

  it('keeps line breaks in verse', () => {
    const verse = [
      'Midway upon the journey of our life',
      'I found myself within a forest dark,',
      'For the straightforward pathway had been lost',
      'Ah me! how hard a thing it is to say',
    ]
    const blocks = analysePages([
      page([...column(lorem(80), 60, 60), ...verse.map((l, i) => run(l, 100, 250 + i * LEAD))]),
    ])
    const poem = blocks.find((b) => b.text.startsWith('Midway'))!
    expect(poem.verse).toBe(true)
    expect(poem.text.split('\n')).toEqual(verse)
  })

  it('can take prose under a short title for prose', () => {
    const pages = [page([run('On Networks', 60, 86), ...column(lorem(80), 60, 100, 90, 0)])]
    expect(tracePages(pages)[0].verse).toBe(true)
    const [prose] = tracePages(pages, { shortLines: 0.4 })
    expect(prose.verse).toBeUndefined()
    expect(prose.text).toMatch(/^On Networks word0 .* word79\.$/)
  })

  it('reads two columns left then right', () => {
    const p = page([
      ...column(lorem(120).replace(/word/g, 'left'), 40, 100, 45),
      ...column(lorem(120).replace(/word/g, 'right'), 320, 100, 45),
    ])
    expect(findGutter(p)).toBeGreaterThan(260)
    expect(findGutter(p)).toBeLessThan(330)
    const text = analysePages([p])
      .map((b) => b.text)
      .join(' ')
    expect(text.indexOf('right0')).toBeGreaterThan(text.indexOf('left119'))
  })

  it('finds no gutter on a single-column page', () =>
    expect(findGutter(page(column(lorem(300), 60, 60)))).toBeNull())

  it('drops text drawn twice for a shadow effect', () => {
    const [b] = analysePages([page([run('Revering', 60, 100, 24), run('Revering', 61, 101, 24)])])
    expect(b.text).toBe('Revering')
  })
})
