// What to say, in order: each top-level block of the page split into sentence-sized pieces.
// Offsets are character offsets into the block's textContent, the same anchors reading
// positions and quotes use, so a piece can be highlighted and saved as a position.

export type Segment = {
  block: number
  start: number
  end: number
  text: string
}

/** Long pieces are split further: some voices stop partway through long utterances. */
const MAX_CHARS = 280
/** Very short sentences ("Yes." "I.") are joined to the next so speech doesn't stutter. */
const MIN_CHARS = 24

/** Sentence ranges [start, end) in `text`, sized for speech. Pure, so it's testable in Node. */
export function sentenceRanges(text: string, lang?: string): [number, number][] {
  // Line breaks in HTML source are just wrapping (Gutenberg breaks every ~70 characters), but
  // the segmenter ends a sentence at each one. Same length, so offsets still match `text`.
  const flat = text.replace(/\s/g, ' ')
  const raw: [number, number][] = []
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(lang || undefined, { granularity: 'sentence' })
    for (const s of seg.segment(flat)) raw.push([s.index, s.index + s.segment.length])
  } else {
    const re = /[^.!?…]+[.!?…]+["'”’)\]]*\s*|[^.!?…]+$/g
    for (let m = re.exec(flat); m; m = re.exec(flat)) raw.push([m.index, m.index + m[0].length])
  }

  // Join short sentences forward (a short last one backward), then split long ones at a
  // comma, semicolon or space.
  const short = ([s, e]: [number, number]) => text.slice(s, e).trim().length < MIN_CHARS
  const joined: [number, number][] = []
  for (const r of raw) {
    const last = joined.at(-1)
    if (last && short(last)) last[1] = r[1]
    else joined.push([r[0], r[1]])
  }
  const tail = joined.at(-1)
  if (joined.length > 1 && tail && short(tail)) joined.splice(-2, 2, [joined.at(-2)![0], tail[1]])
  return joined
    .flatMap(([s, e]) => splitLong(text, s, e))
    .filter(([s, e]) => /\S/.test(text.slice(s, e)))
}

function splitLong(text: string, start: number, end: number): [number, number][] {
  const out: [number, number][] = []
  let s = start
  while (end - s > MAX_CHARS) {
    const window = text.slice(s, s + MAX_CHARS)
    const cut =
      Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '), window.lastIndexOf(': ')) + 2
    const at = cut > MAX_CHARS / 3 ? cut : window.lastIndexOf(' ') + 1 || MAX_CHARS
    out.push([s, s + at])
    s += at
  }
  out.push([s, end])
  return out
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
