// What to say, in order: each top-level block of the page split into sentence-sized pieces.
// Offsets are character offsets into the block's textContent, the same anchors reading
// positions and quotes use, so a piece can be highlighted and saved as a position. The
// splitting itself is shared with Verdandi Writer, in @norn-apps/speech.

import { sentenceRanges } from '@norn-apps/speech'

export type Segment = {
  block: number
  start: number
  end: number
  text: string
}

/** Every speakable piece in a page, in reading order. */
export function buildSegments(content: HTMLElement, lang?: string): Segment[] {
  const out: Segment[] = []
  ;[...content.children].forEach((el, block) => {
    const text = el.textContent ?? ''
    for (const [start, end] of sentenceRanges(text, lang))
      out.push({ block, start, end, text: text.slice(start, end).replace(/\s+/g, ' ').trim() })
  })
  return out.filter((s) => s.text)
}

type Point = { block: number; offset: number }

/** Only what's between two points: whole sentences inside, parts of them at the ends. */
export function clipSegments(
  segments: Segment[],
  content: HTMLElement,
  { start, end }: { start: Point; end: Point },
): Segment[] {
  return segments.flatMap((s) => {
    if (s.block < start.block || s.block > end.block) return []
    const from = s.block === start.block ? Math.max(s.start, start.offset) : s.start
    const to = s.block === end.block ? Math.min(s.end, end.offset) : s.end
    if (from >= to) return []
    const raw = content.children[s.block]?.textContent ?? ''
    const text = raw.slice(from, to).replace(/\s+/g, ' ').trim()
    return /[\p{L}\p{N}]/u.test(text) ? [{ block: s.block, start: from, end: to, text }] : []
  })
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
