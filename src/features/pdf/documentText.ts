// A PDF's whole text, tidied into paragraphs in reading order (books/pdfText.ts), and the way
// back: where each part of it is on the pages. Reading aloud speaks it and marks the page;
// selections on the page are looked up in it.

import { sentenceRanges } from '@norn-apps/speech'
import { repairedOffsets, repairLigatures } from '../../books/ligatures.ts'
import { buildReflow } from '../../books/pdfReflow.ts'
import { tracePages, type PageText, type Piece, type TracedBlock } from '../../books/pdfText.ts'
import type { TocEntry } from '../../books/types.ts'
import type { Segment } from '../tts/segments.ts'

/** A character on a page: `offset` into the text of one of its runs. */
export type PagePoint = { page: number; run: number; offset: number }
/** A character of the tidied text. */
export type TextPoint = { block: number; offset: number }
/** Part of a run: characters `start` to `end` of it. */
export type RunPart = { page: number; run: number; start: number; end: number }

export type DocumentText = {
  pages: PageText[]
  blocks: TracedBlock[]
  /** What to say, a sentence or so each. */
  segments: Segment[]
}

/**
 * Footers can be well up the page, and are a bother in the middle of a sentence. And a paragraph
 * with a short line in it, such as the title it's under, is still prose.
 */
const SPOKEN = { margin: 0.16, shortLines: 0.4 }

function repairedBlocks(
  pages: PageText[],
  options?: Parameters<typeof tracePages>[1],
): TracedBlock[] {
  const traced = tracePages(pages, options)
  const repaired = repairLigatures(traced.map((b) => b.text))
  return traced.map((b, i) =>
    repaired[i] === b.text
      ? b
      : { ...b, text: repaired[i], pieces: movePieces(b.pieces, b.text, repaired[i]) },
  )
}

export function documentText(pages: PageText[], lang?: string): DocumentText {
  const blocks = repairedBlocks(pages, SPOKEN)
  const segments = blocks.flatMap(({ text }, block) =>
    sentenceRanges(text, lang).map(([start, end]) => ({
      block,
      start,
      end,
      text: text.slice(start, end).replace(/\s+/g, ' ').trim(),
    })),
  )
  return { pages, blocks, segments: segments.filter((s) => /[\p{L}\p{N}]/u.test(s.text)) }
}

/** Pieces of a text whose ligatures were spelled out, split where its length changed. */
function movePieces(pieces: Piece[], before: string, after: string): Piece[] {
  const to = repairedOffsets(before, after)
  return pieces.flatMap((p) => {
    const parts: Piece[] = []
    for (let i = 0; i < p.length; i++) {
      const at = to[p.at + i]
      const length = to[p.at + i + 1] - at
      const last = parts.at(-1)
      if (length > 1) parts.push({ ...p, at, length, offset: p.offset + i, ligature: true })
      else if (last && !last.ligature) last.length++
      else parts.push({ ...p, at, length, offset: p.offset + i })
    }
    return parts
  })
}

/** How many characters of its run a piece takes. */
const taken = (p: Piece) => (p.ligature ? 1 : p.length)

/** Where characters `start` to `end` of a block are on the pages. */
export function onPages(doc: DocumentText, block: number, start: number, end: number): RunPart[] {
  return (doc.blocks[block]?.pieces ?? [])
    .filter((p) => p.at < end && p.at + p.length > start)
    .map((p) => ({
      page: p.page,
      run: p.run,
      start: p.offset + (p.ligature ? 0 : Math.max(0, start - p.at)),
      end: p.offset + Math.min(taken(p), end - p.at),
    }))
}

/** How far down its page a run is, top and bottom, from 0 to 1. */
export function runHeight(doc: DocumentText, page: number, run: number): [number, number] {
  const { height, runs } = doc.pages[page]
  const { y, size } = runs[run]
  return [(y - size) / height, (y + size * 0.3) / height]
}

/** Negative when `a` comes before `b` in the PDF, positive when after. */
const compare = (a: PagePoint, b: PagePoint) =>
  a.page - b.page || a.run - b.run || a.offset - b.offset

/**
 * A point on a page in the tidied text. Text that isn't in it (page numbers, running heads)
 * gives the nearest that is: the next for the start of something, the one before for its end.
 */
export function inText(
  doc: Pick<DocumentText, 'blocks'>,
  point: PagePoint,
  side: 'start' | 'end',
): TextPoint | null {
  let best: { block: number; piece: Piece } | null = null
  for (let block = 0; block < doc.blocks.length; block++) {
    for (const piece of doc.blocks[block].pieces) {
      const from = compare(piece, point)
      if (piece.page === point.page && piece.run === point.run && from <= 0) {
        const into = point.offset - piece.offset
        // Between two pieces, the end of one is also the start of the next.
        if (side === 'start' ? into < taken(piece) : into <= taken(piece))
          return { block, offset: piece.at + (into === taken(piece) ? piece.length : into) }
      }
      const nearer =
        side === 'start'
          ? from >= 0 && (!best || compare(piece, best.piece) < 0)
          : from < 0 && (!best || compare(piece, best.piece) > 0)
      if (nearer) best = { block, piece }
    }
  }
  if (!best) return null
  const { block, piece } = best
  return { block, offset: side === 'start' ? piece.at : piece.at + piece.length }
}

const before = (a: TextPoint, b: TextPoint) =>
  a.block < b.block || (a.block === b.block && a.offset < b.offset)

/** The tidied text between two points on the pages, or null when there's none of it there. */
export function passage(doc: DocumentText, from: PagePoint, to: PagePoint) {
  const start = inText(doc, from, 'start')
  const end = inText(doc, to, 'end')
  if (!start || !end || !before(start, end)) return null
  const text = doc.blocks
    .slice(start.block, end.block + 1)
    .map((b, i, { length }) =>
      b.text.slice(i ? 0 : start.offset, i === length - 1 ? end.offset : undefined),
    )
    .join('\n\n')
    .trim()
  return { text, start, end }
}

/** The first segment that starts at or below a place on a page: `down` it, from 0 to 1. */
export function segmentFrom(doc: DocumentText, page: number, down: number): number {
  return doc.segments.findIndex((s) => {
    const [first] = onPages(doc, s.block, s.start, s.end)
    if (!first || first.page < page) return false
    return first.page > page || runHeight(doc, page, first.run)[1] > down
  })
}

/**
 * A selection as the text view (books/pdfReflow.ts) has it, where saved quotes open: a chapter,
 * and offsets into its blocks. Null when there's no text there.
 */
export function inTextView(pages: PageText[], outline: TocEntry[], from: PagePoint, to: PagePoint) {
  const doc = { pages, blocks: repairedBlocks(pages) }
  const start = inText(doc, from, 'start')
  if (!start) return null
  const found = inText(doc, to, 'end')
  const end = found && before(start, found) ? found : start
  const { chapters } = buildReflow(doc.blocks, outline, doc.pages.length)
  const chapterIndex = Math.max(
    0,
    chapters.findLastIndex((c) => c.start <= start.block),
  )
  const chapter = chapters[chapterIndex]
  const last = (chapters[chapterIndex + 1]?.start ?? doc.blocks.length) - 1
  // A quote is kept in one chapter: one that runs on ends with it.
  const stop = end.block > last ? { block: last, offset: doc.blocks[last].text.length } : end
  const point = ({ block, offset }: TextPoint): TextPoint => {
    const { text, verse } = doc.blocks[block]
    // The lines of verse are apart by elements there, not characters.
    const breaks = verse ? text.slice(0, offset).split('\n').length - 1 : 0
    return { block: block - chapter.start, offset: offset - breaks }
  }
  return { chapterIndex, chapterTitle: chapter.title, start: point(start), end: point(stop) }
}
