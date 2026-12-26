import { DOMParser } from 'linkedom'
import { expect, it } from 'vitest'
import { blockOffset, buildSegments, segmentsFrom } from './segments.ts'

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

it('blockOffset finds a spoken word in text with runs of whitespace', () => {
  const raw = '  The  first\n   line'
  const spoken = raw.replace(/\s+/g, ' ').trim()
  const word = (start: number, end: number) =>
    raw.slice(blockOffset(raw, start), blockOffset(raw, end))
  expect(word(0, 3)).toBe('The')
  expect(word(4, 9)).toBe('first')
  expect(word(10, 14)).toBe('line')
  expect(blockOffset(raw, spoken.length)).toBe(raw.length)
})

it('segmentsFrom starts at the selected word and goes on to the end of the page', () => {
  const doc = new DOMParser().parseFromString(
    '<html><body><div id="c"><p>The first sentence is here, plainly. And a second one follows it now.</p><p>Then another paragraph begins right here.</p></div></body></html>',
    'text/html',
  )
  const content = doc.getElementById('c') as unknown as HTMLElement
  const segs = buildSegments(content, 'en')
  const said = (block: number, offset: number) => {
    const from = segmentsFrom(segs, content, { block, offset })
    return from.segments.slice(from.index).map((s) => s.text)
  }
  const second = 'And a second one follows it now.'
  const last = 'Then another paragraph begins right here.'
  expect(said(0, 4)).toEqual(['first sentence is here, plainly.', second, last])
  // From the full stop, or a sentence's own start, the next sentence is whole.
  expect(said(0, 35)).toEqual([second, last])
  expect(said(1, 0)).toEqual([last])
  expect(said(1, last.length)).toEqual([])
  // What came before is still there to skip back to.
  expect(segmentsFrom(segs, content, { block: 1, offset: 5 }).segments[0]).toEqual(segs[0])
})
