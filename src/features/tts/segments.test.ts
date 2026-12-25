import { DOMParser } from 'linkedom'
import { expect, it } from 'vitest'
import { blockOffset, buildSegments, clipSegments } from './segments.ts'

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

it('clipSegments keeps only the selected words, across blocks', () => {
  const doc = new DOMParser().parseFromString(
    '<html><body><div id="c"><p>The first sentence is here, plainly. And a second one follows it now.</p><p>Then another paragraph begins right here.</p><p>Not this.</p></div></body></html>',
    'text/html',
  )
  const content = doc.getElementById('c') as unknown as HTMLElement
  const segs = buildSegments(content, 'en')
  const said = (start: [number, number], end: [number, number]) =>
    clipSegments(segs, content, {
      start: { block: start[0], offset: start[1] },
      end: { block: end[0], offset: end[1] },
    }).map((s) => s.text)
  expect(said([0, 4], [0, 18])).toEqual(['first sentence'])
  expect(said([0, 28], [1, 22])).toEqual([
    'plainly.',
    'And a second one follows it now.',
    'Then another paragraph',
  ])
  // A selection that runs to the very start of the next block takes nothing from it.
  expect(said([1, 0], [2, 0])).toEqual(['Then another paragraph begins right here.'])
})
