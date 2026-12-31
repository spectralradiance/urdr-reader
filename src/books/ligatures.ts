// Ligatures in PDF text. Proper ones (U+FB00 to U+FB06) just expand. Fonts without a Unicode
// map give a placeholder instead (often U+001F, or a private-use character), with no way to
// tell "fi" from "fl"; we pick whichever spells a word the document uses elsewhere.
// Code points are numeric here on purpose: invisible characters in source are easy to lose.

const PROPER = new Map<number, string>([
  [0xfb00, 'ff'],
  [0xfb01, 'fi'],
  [0xfb02, 'fl'],
  [0xfb03, 'ffi'],
  [0xfb04, 'ffl'],
  [0xfb05, 'st'],
  [0xfb06, 'st'],
])

/** Control characters and private-use code points that stand in for a missing glyph. */
const isPlaceholder = (c: number) =>
  (c >= 0x01 && c <= 0x08) ||
  c === 0x0b ||
  c === 0x0c ||
  (c >= 0x0e && c <= 0x1f) ||
  (c >= 0xe000 && c <= 0xf8ff)

// Some fonts' placeholder stands for the whole ligature, others for just its "f" (the second
// letter survives): try both.
const CANDIDATES = ['f', 'fi', 'fl', 'ff', 'ffi', 'ffl']
const LETTER = /\p{L}/u

const expandProper = (t: string) =>
  [...t].map((ch) => PROPER.get(ch.codePointAt(0)!) ?? ch).join('')

const hasPlaceholder = (t: string) => [...t].some((ch) => isPlaceholder(ch.codePointAt(0)!))

const withLigature = (word: string, lig: string) =>
  [...word].map((ch) => (isPlaceholder(ch.codePointAt(0)!) ? lig : ch)).join('')

/** Split into words (letters and placeholders) and the text between them. */
function tokens(t: string): { word: boolean; text: string }[] {
  const out: { word: boolean; text: string }[] = []
  for (const ch of t) {
    const word = LETTER.test(ch) || isPlaceholder(ch.codePointAt(0)!)
    const last = out.at(-1)
    if (last && last.word === word) last.text += ch
    else out.push({ word, text: ch })
  }
  return out
}

/**
 * Where each character of a text went when `repairLigatures` made `after` of it: its index there,
 * and one more for the end.
 */
export function repairedOffsets(before: string, after: string): number[] {
  const special = (c: number) => PROPER.has(c) || isPlaceholder(c)
  const offsets: number[] = []
  let j = 0
  for (let i = 0; i < before.length; i++) {
    offsets.push(j)
    const code = before.charCodeAt(i)
    if (!isPlaceholder(code)) {
      j += PROPER.get(code)?.length ?? 1
      continue
    }
    // What follows it is unchanged, and tells how many letters it became.
    let end = i + 1
    while (end < before.length && end < i + 12 && !special(before.charCodeAt(end))) end++
    const next = before.slice(i + 1, end)
    j += [1, 2, 3].find((n) => after.startsWith(next, j + n)) ?? 1
  }
  return [...offsets, after.length]
}

/**
 * Expand ligatures across a whole document's texts. Placeholders are resolved per word from
 * the document's own vocabulary; failing that, "fi", the commonest.
 */
export function repairLigatures(texts: string[]): string[] {
  const expanded = texts.map(expandProper)
  if (!expanded.some(hasPlaceholder)) return expanded

  const vocabulary = new Set<string>()
  for (const t of expanded)
    for (const tok of tokens(t))
      if (tok.word && !hasPlaceholder(tok.text)) vocabulary.add(tok.text.toLowerCase())

  const fix = (word: string) => {
    for (const lig of CANDIDATES) {
      const tried = withLigature(word, lig)
      if (vocabulary.has(tried.toLowerCase())) return tried
    }
    // Unknown word: an "i" or "l" after the placeholder means it stood for just the "f".
    const i = [...word].findIndex((ch) => isPlaceholder(ch.codePointAt(0)!))
    return withLigature(word, /[il]/.test([...word][i + 1] ?? '') ? 'f' : 'fi')
  }
  return expanded.map((t) =>
    hasPlaceholder(t)
      ? tokens(t)
          .map((tok) => (tok.word && hasPlaceholder(tok.text) ? fix(tok.text) : tok.text))
          .join('')
      : t,
  )
}
