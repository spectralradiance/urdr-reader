// Finds where on a page each spoken word is. The two needn't agree: a transcript has speakers'
// names and headings the recording doesn't, may have been corrected by hand, and shows one chapter
// of several. So runs of words that occur once in both are matched first, and what's between them
// is filled in from both ends.

/** Letters and digits only, so punctuation and capitals make no difference. */
export const bare = (word: string) =>
  word
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

const RUN = 4
/** Gaps up to this many words each side are compared word by word. */
const GAP = 200

/** Where each run of words is, when it's there exactly once. */
function runs(words: string[]): Map<string, number> {
  const at = new Map<string, number>()
  for (let i = 0; i + RUN <= words.length; i++) {
    const key = words.slice(i, i + RUN).join(' ')
    at.set(key, at.has(key) ? -1 : i)
  }
  return at
}

/** The longest list of matches that goes forward in both texts. */
function inOrder(pairs: [number, number][]): [number, number][] {
  const tails: number[] = []
  const before = pairs.map(() => -1)
  pairs.forEach(([, b], i) => {
    let low = 0
    let high = tails.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (pairs[tails[mid]][1] < b) low = mid + 1
      else high = mid
    }
    if (low > 0) before[i] = tails[low - 1]
    tails[low] = i
  })
  const out: [number, number][] = []
  for (let i = tails.at(-1) ?? -1; i >= 0; i = before[i]) out.push(pairs[i])
  return out.toReversed()
}

/**
 * For each word of the page, the spoken word it is, or -1. What's returned only goes forward.
 * Both lists are of `bare` words; empty ones match nothing.
 */
export function align(page: string[], spoken: string[]): number[] {
  const out = page.map(() => -1)
  const theirs = runs(spoken)
  const pairs: [number, number][] = []
  for (const [key, i] of runs(page)) {
    const j = theirs.get(key)
    if (i >= 0 && j !== undefined && j >= 0) pairs.push([i, j])
  }
  const anchors = inOrder(pairs.toSorted((a, b) => a[0] - b[0]))
  // Nothing sure: a very short text, or another one altogether.
  if (!anchors.length) {
    if (page.length <= GAP && spoken.length <= GAP)
      between(page, spoken, out, 0, page.length, 0, spoken.length)
    return out
  }
  let i = 0
  let j = 0
  for (const [a, b] of [...anchors, [page.length, spoken.length] as const]) {
    // Runs overlap, so most begin inside the last one.
    if (a < i || b < j) continue
    // Before the first anchor and after the last, only what touches it: the rest is another chapter.
    between(page, spoken, out, i, a, j, b)
    if (a === page.length) break
    let k = 0
    while (a + k < page.length && page[a + k] === spoken[b + k] && page[a + k]) {
      out[a + k] = b + k
      k++
    }
    i = a + k
    j = b + k
  }
  return out
}

function between(
  page: string[],
  spoken: string[],
  out: number[],
  i0: number,
  i1: number,
  j0: number,
  j1: number,
) {
  while (i0 < i1 && j0 < j1 && page[i0] && page[i0] === spoken[j0]) out[i0++] = j0++
  while (i0 < i1 && j0 < j1 && page[i1 - 1] && page[i1 - 1] === spoken[j1 - 1]) out[--i1] = --j1
  const n = i1 - i0
  const m = j1 - j0
  if (n <= 0 || m <= 0 || n > GAP || m > GAP) return
  // The most words in common, in order.
  const best = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      best[i][j] =
        page[i0 + i] && page[i0 + i] === spoken[j0 + j]
          ? best[i + 1][j + 1] + 1
          : Math.max(best[i + 1][j], best[i][j + 1])
  for (let i = 0, j = 0; i < n && j < m;) {
    if (page[i0 + i] && page[i0 + i] === spoken[j0 + j]) out[i0 + i++] = j0 + j++
    else if (best[i + 1][j] >= best[i][j + 1]) i++
    else j++
  }
}

/** The last of a sorted list that's at or before `value`, or -1. */
export function lastAt<T>(list: readonly T[], value: number, of: (item: T) => number): number {
  let low = 0
  let high = list.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (of(list[mid]) <= value) low = mid + 1
    else high = mid
  }
  return low - 1
}
