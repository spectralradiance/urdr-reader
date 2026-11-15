import { DOMParser } from 'linkedom'
import { describe, expect, it } from 'vitest'
import { buildSegments, sentenceRanges } from './segments.ts'

const pieces = (text: string) => sentenceRanges(text, 'en').map(([s, e]) => text.slice(s, e))

describe('sentenceRanges', () => {
  it('splits sentences and covers the text without gaps', () => {
    const text =
      'It was a bright cold day in April, and the clocks were striking. Winston Smith hurried home through the glass doors.'
    const ranges = sentenceRanges(text, 'en')
    expect(ranges).toHaveLength(2)
    expect(ranges[0][0]).toBe(0)
    expect(ranges.at(-1)?.[1]).toBe(text.length)
    for (let i = 1; i < ranges.length; i++) expect(ranges[i][0]).toBe(ranges[i - 1][1])
  })

  it('joins very short sentences to the next', () =>
    expect(pieces('Yes. No. I said that the tide was turning, and it was.')).toHaveLength(1))

  it('splits long sentences at a comma or a space', () => {
    const long = Array.from({ length: 40 }, (_, i) => `clause number ${i}`).join(', ') + '.'
    const parts = pieces(long)
    expect(parts.length).toBeGreaterThan(1)
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(280)
    expect(parts.join('')).toBe(long)
  })

  it('treats line breaks inside a paragraph as spaces', () =>
    expect(
      pieces('rendered into English prose for the use of those who cannot read the\noriginal'),
    ).toHaveLength(1))

  it('folds a short last sentence into the one before', () =>
    expect(pieces('The ship sailed out of the harbour at dawn. Then rain.')).toHaveLength(1))

  it('ignores whitespace-only text', () => expect(sentenceRanges('  \n ', 'en')).toEqual([]))
})

it('buildSegments indexes top-level blocks with offsets into their text', () => {
  const doc = new DOMParser().parseFromString(
    '<html><body><div id="c"><h2>Chapter One</h2><p>The first sentence is here, plainly. <em>And a second</em> follows it now.</p><hr><p></p></div></body></html>',
    'text/html',
  )
  const content = doc.getElementById('c') as unknown as HTMLElement
  const segs = buildSegments(content, 'en')
  expect(segs.map((s) => s.block)).toEqual([0, 1, 1])
  const p = content.children[1].textContent ?? ''
  for (const s of segs.filter((x) => x.block === 1))
    expect(p.slice(s.start, s.end).trim()).toBe(s.text)
})
