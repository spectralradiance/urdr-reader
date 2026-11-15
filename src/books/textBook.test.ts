import { describe, expect, it } from 'vitest'
import { chapterize, decodeText, markdownBlocks, textBlocks } from './textBook.ts'

const NL = String.fromCharCode(10)
const words = (n: number, w = 'word') => Array.from({ length: n }, () => w).join(' ')

describe('markdownBlocks', () => {
  it('reads front matter and takes a lone h1 as the title', () => {
    const md = `---\ntitle: "Notes on Things"\nauthors:\n  - Ann Lee\n  - Bo Chan\nlang: fr\n---\n# Ignored Title\n\nIntro *here*.\n\n## One\n\nText.\n`
    const { blocks, meta } = markdownBlocks(md)
    expect(meta).toEqual({
      title: 'Notes on Things',
      authors: ['Ann Lee', 'Bo Chan'],
      language: 'fr',
    })
    expect(blocks.map((b) => b.heading?.text ?? b.html.trim())).toEqual([
      '<p>Intro <em>here</em>.</p>',
      'One',
      '<p>Text.</p>',
    ])
  })

  it('uses the h1 for the title without front matter', () =>
    expect(markdownBlocks('# My Book\n\ntext').meta.title).toBe('My Book'))

  it('drops images and links to files beside the Markdown, keeps web ones', () => {
    const { blocks } = markdownBlocks(
      '![a cat](img/cat.png) ![web](https://e.x/a.png) [local](other.md) [web](https://e.x)',
    )
    const html = blocks[0].html
    expect(html).toContain('a cat')
    expect(html).not.toContain('img/cat.png')
    expect(html).toContain('src="https://e.x/a.png"')
    expect(html).not.toContain('other.md')
    expect(html).toContain('href="https://e.x"')
  })
})

describe('textBlocks', () => {
  it('strips Gutenberg furniture, joins wrapped lines and finds chapters', () => {
    const txt = [
      'The Project Gutenberg eBook of Tales',
      'Title: Tales of the',
      '       Long Night',
      'Author: Ann Lee',
      'Language: English',
      '*** START OF THE PROJECT GUTENBERG EBOOK TALES ***',
      '',
      'CHAPTER I.',
      '',
      'It was a dark night, and the wind blew hard over the',
      'moor; nobody went out of doors at all that evening.',
      '',
      '    The owl and the pussycat',
      '    Went to sea in a boat',
      '',
      '*** END OF THE PROJECT GUTENBERG EBOOK TALES ***',
      'licence text',
    ].join('\n')
    const { blocks, meta } = textBlocks(txt)
    expect(meta).toEqual({ title: 'Tales of the Long Night', authors: ['Ann Lee'], language: 'en' })
    expect(blocks[0].heading).toEqual({ level: 2, text: 'CHAPTER I.' })
    expect(blocks[1].html).toBe(
      '<p>It was a dark night, and the wind blew hard over the moor; nobody went out of doors at all that evening.</p>',
    )
    expect(blocks[2].html).toBe(
      '<p class="verse">The owl and the pussycat<br>Went to sea in a boat</p>',
    )
    expect(blocks).toHaveLength(3)
  })

  it('treats each line as a paragraph when lines are not wrapped', () => {
    const long = words(40) + '.'
    const { blocks } = textBlocks(
      ['Contents', 'Alpha', 'Beta', 'Gamma', '', 'Alpha', long, 'Beta', long].join('\n'),
    )
    // The run of short lines is a list; after a blank line, short lines alone are headings.
    expect(blocks.slice(0, 4).every((b) => !b.heading)).toBe(true)
    expect(blocks[4].heading?.text).toBe('Alpha')
    expect(blocks[6].heading?.text).toBe('Beta')
    expect(blocks[5].html).toBe(`<p>${long}</p>`)
  })
})

const p = (n: number) => ({ html: `<p>${words(n)}</p>`, words: n })
const h = (level: number, text: string) => ({ heading: { level, text }, html: text, words: 1 })

it('reads numbered headings as an outline', () => {
  const long = words(40) + '.'
  const lines = ['1. Early', long, 'a. First', long, 'i. Sources', long]
  const { blocks } = textBlocks(lines.join(NL))
  expect(blocks.flatMap((b) => (b.heading ? [b.heading.level] : []))).toEqual([2, 3, 4])
})

it('keeps a short document with sections as one untitled chapter', () => {
  const md = ['Intro words here.', '## A', 'Some text.', '## B', 'More.'].join(NL + NL)
  const { blocks } = markdownBlocks(md)
  const { chapters, toc } = chapterize(blocks)
  expect(chapters.map((c) => c.title)).toEqual([''])
  expect(toc.map((e) => e.title)).toEqual(['A', 'B'])
})

describe('chapterize', () => {
  it('splits at the shallowest repeated heading level and anchors the contents', () => {
    const { chapters, toc, anchors } = chapterize([
      p(30),
      h(2, 'One'),
      p(2000),
      h(3, 'One a'),
      p(2000),
      h(2, 'Two'),
      p(2000),
    ])
    expect(chapters.map((c) => c.title)).toEqual(['One', 'Two'])
    expect(chapters[0].html).toContain('<h3 id="h-1">One</h3>')
    expect(toc).toEqual([
      { title: 'One', level: 1, chapterIndex: 0, anchor: 'h-1' },
      { title: 'One a', level: 2, chapterIndex: 0, anchor: 'h-3' },
      { title: 'Two', level: 1, chapterIndex: 1, anchor: 'h-5' },
    ])
    expect(anchors['h-5']).toBe(1)
  })

  it('groups an article’s short sections into chapters of reasonable length', () => {
    const blocks = Array.from({ length: 20 }, (_, i) => [h(3, `S${i}`), p(300)]).flat()
    const { chapters, toc } = chapterize(blocks)
    expect(chapters.length).toBeLessThan(6)
    expect(toc).toHaveLength(20)
  })

  it('splits text with no headings by length', () => {
    const { chapters } = chapterize(Array.from({ length: 100 }, () => p(300)))
    expect(chapters.length).toBeGreaterThan(3)
    expect(chapters[0].title).toBe('Part 1')
  })
})

it('decodes Windows-1252 when the bytes are not UTF-8', () =>
  expect(decodeText(new Uint8Array([0x93, 0x68, 0x69, 0x94]).buffer)).toBe('“hi”'))
