// Finding a line in a book the reader can open, by its words. Case, punctuation, accents and
// line breaks are ignored, since a quote and the book it's from rarely agree on them.

type Point = { block: number; offset: number }

export interface LineHit {
  chapterIndex: number
  chapterTitle: string
  /** Offsets into the chapter's top-level blocks, as saved quotes and reading places use. */
  start: Point
  end: Point
  /** The words found, with a little of what's around them. */
  before: string
  match: string
  after: string
}

export interface LineSearch {
  hits: LineHit[]
  /** Only some of the words were found together: another edition or translation, perhaps. */
  partial: boolean
}

/** A chapter's words with everything but letters and digits taken out, and the way back. */
export interface ChapterText {
  index: number
  title: string
  blocks: string[]
  /** Where lines break within each block, which its text alone doesn't show. */
  breaks: ReadonlySet<number>[]
  key: string
  /** For each character of `key`: its block, and where in the block it is. */
  block: Uint32Array
  offset: Uint32Array
}

const MARKS = /\p{M}+/gu
const WORDISH = /[\p{L}\p{N}]/u
const AROUND = 70

const foldChar = (c: string) =>
  c < '\x80' ? c.toLowerCase() : c.normalize('NFKD').replace(MARKS, '').toLowerCase()

/** Just the letters and digits, folded. */
export function lineKey(text: string): string {
  let out = ''
  for (const c of text) for (const f of foldChar(c)) if (WORDISH.test(f)) out += f
  return out
}

export function chapterText(
  index: number,
  title: string,
  blocks: string[],
  breaks: ReadonlySet<number>[] = [],
): ChapterText {
  const key: string[] = []
  const block: number[] = []
  const offset: number[] = []
  blocks.forEach((text, b) => {
    let at = 0
    for (const c of text) {
      for (const f of foldChar(c))
        if (WORDISH.test(f))
          // One entry for each UTF-16 unit, so positions in the joined string line up.
          for (let u = 0; u < f.length; u++) {
            key.push(f[u]!)
            block.push(b)
            offset.push(at)
          }
      at += c.length
    }
  })
  return {
    index,
    title,
    blocks,
    breaks,
    key: key.join(''),
    block: Uint32Array.from(block),
    offset: Uint32Array.from(offset),
  }
}

/** Whether a word begins here, so "art" isn't found inside "heart". */
function beginsWord(c: ChapterText, i: number): boolean {
  if (i === 0 || c.block[i] !== c.block[i - 1]) return true
  const [was, at] = [c.offset[i - 1]!, c.offset[i]!]
  return at - was > 1 || (c.breaks[c.block[i]!]?.has(at) ?? false)
}

const tidy = (s: string) => s.replace(/\s+/g, ' ')

/** Part of a block, to show: with a space where its lines break. */
function shown(c: ChapterText, block: number, from: number, to?: number): string {
  const text = c.blocks[block]!
  const end = Math.min(to ?? text.length, text.length)
  const at = [...(c.breaks[block] ?? [])].filter((b) => b > from && b < end)
  return tidy([from, ...at].map((a, i) => text.slice(a, at[i] ?? end)).join(' '))
}

function hitAt(c: ChapterText, from: number, to: number): LineHit {
  const start = { block: c.block[from]!, offset: c.offset[from]! }
  const last = { block: c.block[to - 1]!, offset: c.offset[to - 1]! }
  const lastText = c.blocks[last.block]!
  // Take in the whole last character, and any mark that closes the sentence.
  const close = /^.[\p{M}]*[.,;:!?…’”"')\]]*/su.exec(lastText.slice(last.offset))![0].length
  const end = { block: last.block, offset: last.offset + close }
  const match =
    start.block === end.block
      ? shown(c, start.block, start.offset, end.offset)
      : [
          shown(c, start.block, start.offset),
          ...c.blocks
            .slice(start.block + 1, end.block)
            .map((_, i) => shown(c, start.block + 1 + i, 0)),
          shown(c, end.block, 0, end.offset),
        ].join(' / ')
  const left = Math.max(0, start.offset - AROUND)
  const right = end.offset + AROUND
  const gap = (p: Point) => (c.breaks[p.block]?.has(p.offset) ? ' ' : '')
  return {
    chapterIndex: c.index,
    chapterTitle: c.title,
    start,
    end,
    before: (left ? '…' : '') + shown(c, start.block, left, start.offset) + gap(start),
    match,
    after: gap(end) + shown(c, end.block, end.offset, right) + (right < lastText.length ? '…' : ''),
  }
}

function every(chapters: ChapterText[], key: string, limit: number): LineHit[] {
  const out: LineHit[] = []
  if (!key) return out
  for (const c of chapters)
    for (let i = c.key.indexOf(key); i >= 0 && out.length < limit; i = c.key.indexOf(key, i + 1))
      if (beginsWord(c, i)) out.push(hitAt(c, i, i + key.length))
  return out
}

const LONG_ENOUGH = 12

/** The pieces in order in one chapter, for a quote that leaves some words out. */
function inOrder(chapters: ChapterText[], keys: string[], limit: number): LineHit[] {
  const out: LineHit[] = []
  for (const c of chapters) {
    const from = c.key.indexOf(keys[0]!)
    let at = from
    for (const k of keys.slice(1)) {
      if (at < 0) break
      at = c.key.indexOf(k, at)
    }
    if (at >= 0 && out.length < limit) out.push(hitAt(c, from, at + keys.at(-1)!.length))
  }
  return out
}

const DIGIT = /\p{N}/gu
const wordsOnly = new WeakMap<ChapterText, ChapterText>()

/** The chapter with numbers left out too: verse numbers and note marks fall between words. */
function withoutNumbers(c: ChapterText): ChapterText {
  const known = wordsOnly.get(c)
  if (known) return known
  const keep = Uint32Array.from([...c.key.matchAll(/[^\p{N}]/gu)].map((m) => m.index))
  const out: ChapterText = {
    ...c,
    key: c.key.replace(DIGIT, ''),
    block: keep.map((i) => c.block[i]!),
    offset: keep.map((i) => c.offset[i]!),
  }
  wordsOnly.set(c, out)
  return out
}

/** Where these words are. Failing that, where the longest sentence among them is. */
export function findLine(chapters: ChapterText[], text: string, limit = 20): LineSearch {
  const whole = every(chapters, lineKey(text), limit)
  if (whole.length) return { hits: whole, partial: false }
  const wordsKey = lineKey(text).replace(DIGIT, '')
  if (wordsKey.length >= LONG_ENOUGH) {
    const hits = every(chapters.map(withoutNumbers), wordsKey, limit)
    if (hits.length) return { hits, partial: false }
  }

  const pieces = text
    .split(/\[?(?:\.\s?\.\s?\.|…)\]?/)
    .map(lineKey)
    .filter((k) => k.length >= LONG_ENOUGH)
  if (pieces.length > 1) {
    const hits = inOrder(chapters, pieces, limit)
    if (hits.length) return { hits, partial: false }
  }

  const sentences = text
    .split(/[.!?;:…\n]+/)
    .map(lineKey)
    .filter((k) => k.length >= LONG_ENOUGH)
    .toSorted((a, b) => b.length - a.length)
  for (const key of sentences.slice(0, 5)) {
    const hits = every(chapters, key, limit)
    if (hits.length) return { hits, partial: true }
  }
  return { hits: [], partial: false }
}
