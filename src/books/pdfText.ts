// PDF text → paragraphs and headings. A PDF is positioned glyph runs, not text: this rebuilds
// lines from positions, columns from gaps, paragraphs from spacing and indents, and drops
// running heads, footers and page numbers. Pure and synchronous, so it's tested in Node.

/** One run of text, in top-down page coordinates (y is the baseline). */
export type TextRun = { str: string; x: number; y: number; w: number; size: number }

/** Characters taken from a run: `length` of them, `at` in the text they became. */
export type Piece = {
  at: number
  length: number
  page: number
  run: number
  offset: number
  /** The one character these are written as on the page: a ligature, since spelled out. */
  ligature?: boolean
}

/** Text with the runs it came from. Spaces and line breaks put in between have no piece. */
type Traced = { text: string; pieces: Piece[] }

export type PageText = { width: number; height: number; runs: TextRun[] }

export type Block = {
  kind: 'p' | 'h2' | 'h3'
  /** Lines of a paragraph; joined with spaces, or kept apart as verse. */
  text: string
  /** True when the line breaks are meaningful (poetry, addresses, lists). */
  verse?: boolean
  /** 0-based page where the block starts. */
  page: number
}

export type TracedBlock = Block & { pieces: Piece[] }

type Line = Traced & {
  x: number
  right: number
  y: number
  size: number
  page: number
}

const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = xs.toSorted((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

const TERMINAL = /[.!?:;…"”’)\]]$/
const PAGE_NUMBER = /^(page\s+)?([0-9]{1,4}|[ivxlcdm]{1,7})$/i

type NumberedRun = TextRun & { run: number }

/** Add a run's text to a line's, its whitespace collapsed. */
function addRun(line: Traced, { str, run }: NumberedRun, page: number) {
  for (let offset = 0; offset < str.length; offset++) {
    const space = /\s/.test(str[offset])
    if (space && (!line.text || line.text.endsWith(' '))) continue
    const at = line.text.length
    const last = line.pieces.at(-1)
    if (last?.run === run && last.at + last.length === at && last.offset + last.length === offset)
      last.length++
    else line.pieces.push({ at, length: 1, page, run, offset })
    line.text += space ? ' ' : str[offset]
  }
}

/** Add one text to the end of another. */
function addText(to: Traced, { text, pieces }: Traced) {
  const by = to.text.length
  to.text += text
  for (const p of pieces) to.pieces.push({ ...p, at: p.at + by })
}

/** Shorten a text to `length`. */
function cut(t: Traced, length: number) {
  t.text = t.text.slice(0, length)
  while (t.pieces.length && t.pieces.at(-1)!.at >= length) t.pieces.pop()
  const last = t.pieces.at(-1)
  if (last) last.length = Math.min(last.length, length - last.at)
}

/** Runs on one baseline become a line, with spaces where the gaps are. */
function toLines(runs: NumberedRun[], page: number): Line[] {
  const sorted = runs
    .filter((r) => r.str.trim() || r.str === ' ')
    .toSorted((a, b) => a.y - b.y || a.x - b.x)
  const rows: NumberedRun[][] = []
  for (const r of sorted) {
    const row = rows.at(-1)
    if (row && Math.abs(row[0].y - r.y) < Math.max(row[0].size, r.size) * 0.45) row.push(r)
    else rows.push([r])
  }
  return rows
    .map((row) => {
      row.sort((a, b) => a.x - b.x)
      const line: Traced = { text: '', pieces: [] }
      let end = -Infinity
      const kept: TextRun[] = []
      for (const r of row) {
        // Shadowed or outlined lettering draws the same text twice, a hair apart.
        if (kept.some((k) => k.str === r.str && Math.abs(k.x - r.x) < r.size * 0.5)) continue
        kept.push(r)
        const gap = r.x - end
        if (line.text && gap > r.size * 0.15 && !line.text.endsWith(' ') && !/^\s/.test(r.str))
          line.text += ' '
        addRun(line, r, page)
        end = Math.max(end, r.x + r.w)
      }
      if (line.text.endsWith(' ')) cut(line, line.text.length - 1)
      const words = row.filter((r) => r.str.trim())
      return {
        ...line,
        x: words[0]?.x ?? row[0].x,
        right: end,
        y: median(row.map((r) => r.y)),
        size: median(words.map((r) => r.size)),
        page,
      }
    })
    .filter((l) => l.text)
}

/**
 * A page with two columns has a vertical strip near the middle that no text crosses. Returns
 * its x, or null for a single column.
 */
export function findGutter(page: PageText): number | null {
  const runs = page.runs.filter((r) => r.str.trim())
  if (runs.length < 20) return null
  const buckets = 60
  const step = page.width / buckets
  const cover = Array.from({ length: buckets }, () => 0)
  for (const r of runs)
    for (let b = Math.floor(r.x / step); b <= Math.floor((r.x + r.w) / step); b++)
      if (b >= 0 && b < buckets) cover[b]++
  const busiest = Math.max(...cover)
  let best: number | null = null
  for (let b = Math.floor(buckets * 0.35); b <= Math.ceil(buckets * 0.65); b++) {
    if (cover[b] > busiest * 0.04) continue
    const left = cover.slice(0, b).reduce((n, c) => n + c, 0)
    const right = cover.slice(b + 1).reduce((n, c) => n + c, 0)
    const total = left + right
    if (left > total * 0.25 && right > total * 0.25) {
      best = (b + 0.5) * step
      break
    }
  }
  return best
}

/** Lines in reading order: a full-width top (titles), then each column top to bottom. */
function pageLines(page: PageText, index: number): Line[] {
  const gutter = findGutter(page)
  const runs = page.runs.map((r, run) => ({ ...r, run }))
  if (gutter === null) return toLines(runs, index)
  const crossing = runs.filter((r) => r.x < gutter && r.x + r.w > gutter)
  const left = runs.filter((r) => r.x + r.w <= gutter)
  const right = runs.filter((r) => r.x >= gutter)
  return [...toLines(crossing, index), ...toLines(left, index), ...toLines(right, index)]
}

const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/[0-9ivxlcdm]+/g, '#')
    .replace(/\s+/g, ' ')

/**
 * Running heads and footers: short lines at a page edge that repeat across many pages.
 * `margin` is how far from the edge they can be, as a part of the page's height.
 */
function stripFurniture(pages: Line[][], heights: number[], margin: number): Line[][] {
  const counts = new Map<string, number>()
  const within = (l: Line, m: number) =>
    l.y < heights[l.page] * m || l.y > heights[l.page] * (1 - m)
  const edge = (l: Line) => within(l, margin)
  for (const lines of pages) {
    const seen = new Set<string>()
    for (const l of lines) if (edge(l) && l.text.length < 120) seen.add(normalise(l.text))
    for (const k of seen) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const repeats = Math.max(3, pages.length * 0.15)
  return pages.map((lines) =>
    lines.filter(
      (l) =>
        !(within(l, 0.1) && PAGE_NUMBER.test(l.text)) &&
        !(edge(l) && (counts.get(normalise(l.text)) ?? 0) >= repeats),
    ),
  )
}

/** Turn every page's text into blocks, in reading order. */
export function analysePages(pages: PageText[]): Block[] {
  return tracePages(pages).map(({ kind, text, verse, page }) => ({ kind, text, verse, page }))
}

/**
 * The same blocks, each with where on the pages its text is. The text view's blocks are stored,
 * and saved quotes have their places in them, so it keeps to the defaults it was made with.
 */
export function tracePages(
  pages: PageText[],
  {
    /** How far from a page's edge running heads and footers are looked for. */
    margin = 0.1,
    /** The part of a paragraph's lines that has to be short for it to be verse; 0 for any. */
    shortLines = 0,
  } = {},
): TracedBlock[] {
  const lines = stripFurniture(
    pages.map((p, i) => pageLines(p, i)),
    pages.map((p) => p.height),
    margin,
  )
  const all = lines.flat()
  const body = median(all.map((l) => l.size)) || 10
  // Typical baseline-to-baseline distance for body text.
  const gaps: number[] = []
  for (const page of lines)
    for (let i = 1; i < page.length; i++) {
      const d = page[i].y - page[i - 1].y
      if (d > 0 && Math.abs(page[i].size - body) < body * 0.15) gaps.push(d)
    }
  const leading = median(gaps) || body * 1.2

  const blocks: TracedBlock[] = []
  type Para = { lines: Line[]; short: number }
  const isVerse = (p: Para) => p.short > p.lines.length * shortLines
  let para: Para | null = null
  const flush = () => {
    if (!para) return
    blocks.push({
      kind: 'p',
      ...joinLines(para.lines, isVerse(para)),
      verse: isVerse(para) || undefined,
      page: para.lines[0].page,
    })
    para = null
  }

  for (const page of lines) {
    // Where this page's text column starts and ends, for indents and short lines.
    const bodyLines = page.filter((l) => Math.abs(l.size - body) < body * 0.15)
    const leftEdge = median(bodyLines.map((l) => l.x))
    // Near the longest line, ignoring the odd outlier.
    const rights = bodyLines.map((l) => l.right).toSorted((a, b) => a - b)
    const rightEdge = rights[Math.floor(rights.length * 0.95)] ?? 0
    const fill = (l: Line) => (l.right - leftEdge) / Math.max(1, rightEdge - leftEdge)
    let prev: Line | null = null
    let afterHeading = false

    for (const line of page) {
      const ratio = line.size / body
      if (ratio >= 1.2 && line.text.length < 160) {
        flush()
        const kind = ratio >= 1.6 ? 'h2' : 'h3'
        const last = blocks.at(-1)
        // A heading set over two lines stays one heading.
        if (
          last?.kind === kind &&
          prev &&
          prev.size === line.size &&
          line.y - prev.y < line.size * 2
        ) {
          last.text += ' '
          addText(last, line)
        } else blocks.push({ kind, text: line.text, page: line.page, pieces: line.pieces })
        prev = line
        afterHeading = true
        continue
      }

      const p = para as Para | null
      const last = p?.lines.at(-1)
      const gap = prev && prev.page === line.page ? line.y - prev.y : 0
      const indented = line.x - leftEdge > body * 0.8
      const lastShort = last ? rightEdge - last.right > body * 3 : false
      const newPara =
        !p ||
        afterHeading ||
        gap > leading * 1.5 ||
        (indented && !isVerse(p) && last !== undefined && last.x - leftEdge <= body * 0.8) ||
        (lastShort && last !== undefined && TERMINAL.test(last.text) && !isVerse(p))

      if (newPara) {
        flush()
        para = { lines: [line], short: 0 }
      } else if (p && last) {
        // A line well short of the column that doesn't end a sentence, followed by more: the
        // line breaks matter (verse). Ragged-right prose stays well above this.
        if (fill(last) < 0.72 && !TERMINAL.test(last.text) && !last.text.endsWith('-')) p.short++
        p.lines.push(line)
      }
      prev = line
      afterHeading = false
    }
    // A paragraph that runs over the page break continues; one that ended there doesn't.
    const open = para as Para | null
    if (open && TERMINAL.test(open.lines.at(-1)!.text) && !isVerse(open)) flush()
  }
  flush()
  return blocks
}

/** Join wrapped lines, mending words hyphenated across a line break; verse keeps its lines. */
function joinLines(lines: Line[], verse: boolean): Traced {
  const out: Traced = { text: '', pieces: [] }
  for (const l of lines) {
    if (out.text) {
      if (verse) out.text += '\n'
      else if (/\p{Ll}-$/u.test(out.text.slice(-3)) && /^\p{Ll}/u.test(l.text))
        cut(out, out.text.length - 1)
      else out.text += ' '
    }
    addText(out, l)
  }
  return out
}
