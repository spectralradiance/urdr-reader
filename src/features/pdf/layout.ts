import type { PdfInfo } from '../../books/types.ts'

/** Space between pages, and above the first. */
export const GAP = 16

/** Where each page starts and how tall it is, at a given page width. Pure, for tests. */
export function pageLayout(sizes: PdfInfo['sizes'], fitWidth: number, zoom: number) {
  const tops: number[] = []
  const heights: number[] = []
  const widths: number[] = []
  // Pages share one width: the widest page fills it, narrower ones keep their proportion.
  const widest = Math.max(...sizes.map(([w]) => w), 1)
  let y = GAP
  for (const [w, h] of sizes) {
    const width = (fitWidth * zoom * w) / widest
    tops.push(y)
    widths.push(width)
    heights.push((width * h) / w)
    y += heights.at(-1)! + GAP
  }
  return { tops, heights, widths, total: y }
}

/** The page under a line 30% down the screen. */
export function pageAt(tops: number[], scrollTop: number, viewport: number): number {
  const line = scrollTop + viewport * 0.3
  let lo = 0
  let hi = tops.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (tops[mid] <= line) lo = mid
    else hi = mid - 1
  }
  return lo
}
