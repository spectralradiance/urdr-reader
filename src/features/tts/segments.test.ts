import { DOMParser } from 'linkedom'
import { expect, it } from 'vitest'
import { buildSegments } from './segments.ts'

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
