// What to say, in order: each top-level block of the page split into sentence-sized pieces.
// Offsets are character offsets into the block's textContent, the same anchors reading
// positions and quotes use, so a piece can be highlighted and saved as a position. The
// splitting itself is shared with Verdandi Writer, in @norn-apps/speech.

import { sentenceRanges } from '@norn-apps/speech'
import { REPEAT } from '../reader/titles.ts'

export type Segment = {
  block: number
  start: number
  end: number
  text: string
}

/** An element's text with hidden repeats (reader/titles.ts) blanked out, so offsets still hold. */
function shownText(el: Element): string {
  const text = el.textContent ?? ''
  if (el.hasAttribute(REPEAT)) return ' '.repeat(text.length)
  if (!el.querySelector(`[${REPEAT}]`)) return text
  return [...el.childNodes]
    .map((n) => (n.nodeType === 1 ? shownText(n as Element) : n.nodeType === 3 ? n.nodeValue : ''))
    .join('')
}

/** Every speakable piece in a page, in reading order. */
export function buildSegments(content: HTMLElement, lang?: string): Segment[] {
  const out: Segment[] = []
  ;[...content.children].forEach((el, block) => {
    const text = shownText(el)
    for (const [start, end] of sentenceRanges(text, lang))
      out.push({ block, start, end, text: text.slice(start, end).replace(/\s+/g, ' ').trim() })
  })
  return out.filter((s) => s.text)
}

type Point = { block: number; offset: number }

/**
 * Everything on the page, with the sentence holding `at` cut to begin there, and the index of the
 * piece to start speaking at (the number of pieces when nothing is left to say).
 */
export function segmentsFrom(
  segments: Segment[],
  content: HTMLElement | { textOf: (block: number) => string },
  at: Point,
): { segments: Segment[]; index: number } {
  const after = (s: Segment) => s.block > at.block || (s.block === at.block && s.end > at.offset)
  const index = segments.findIndex(after)
  if (index < 0) return { segments, index: segments.length }
  const s = segments[index]
  if (s.block !== at.block || s.start >= at.offset) return { segments, index }
  const raw =
    'textOf' in content ? content.textOf(s.block) : (content.children[s.block]?.textContent ?? '')
  const text = raw.slice(at.offset, s.end).replace(/\s+/g, ' ').trim()
  // Only the full stop was left of it: go on to the next.
  if (!/[\p{L}\p{N}]/u.test(text)) return { segments, index: index + 1 }
  return { segments: segments.with(index, { ...s, start: at.offset, text }), index }
}

/**
 * Where an offset into a segment's spoken `text` falls in its block's text, given `raw`, the
 * block's text from the segment's start to its end: the spoken text has its whitespace
 * collapsed and trimmed, so the two drift apart wherever the page had runs of spaces or lines.
 */
export function blockOffset(raw: string, spoken: number): number {
  const space = (i: number) => /\s/.test(raw[i])
  let i = 0
  while (i < raw.length && space(i)) i++
  for (let k = 0; i < raw.length && k < spoken; k++) {
    if (space(i)) while (i < raw.length && space(i)) i++
    else i++
  }
  return i
}
