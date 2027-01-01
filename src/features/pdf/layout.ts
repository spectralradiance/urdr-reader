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

/** Space around the pages shown at once, and between two. */
const EDGE = 8
const FOLD = 4

type Box = { w: number; h: number }

/** The pages shown together with `page`: itself, or two as in an open book, the cover alone. */
export function spreadOf(page: number, pages: number, two: boolean): number[] {
  if (!two || page === 0) return [page]
  const left = page % 2 ? page : page - 1
  return left + 1 < pages ? [left, left + 1] : [left]
}

/** The scale at which pages side by side are all in view. */
function fit(sizes: PdfInfo['sizes'], box: Box) {
  const width = sizes.reduce((sum, [w]) => sum + w, 0)
  const height = Math.max(...sizes.map(([, h]) => h))
  const across = box.w - EDGE * 2 - FOLD * (sizes.length - 1)
  return Math.max(0.05, Math.min(across / width, (box.h - EDGE * 2) / height))
}

/** Whether there's room for two pages that are about as large as one alone would be. */
export function roomForTwo(sizes: PdfInfo['sizes'], box: Box): boolean {
  const largest: [number, number] = [
    Math.max(...sizes.map(([w]) => w)),
    Math.max(...sizes.map(([, h]) => h)),
  ]
  return sizes.length > 2 && fit([largest, largest], box) >= fit([largest], box) * 0.85
}

/** Places pages side by side in the middle of the box, or from its edge where they're larger. */
export function placeSpread(sizes: PdfInfo['sizes'], box: Box, zoom: number) {
  const scale = fit(sizes, box) * zoom
  const inner = sizes.reduce((sum, [w]) => sum + w * scale, FOLD * (sizes.length - 1))
  const tallest = Math.max(...sizes.map(([, h]) => h * scale))
  const width = Math.max(box.w, inner + EDGE * 2)
  const height = Math.max(box.h, tallest + EDGE * 2)
  let left = (width - inner) / 2
  const places = sizes.map(([w, h]) => {
    const place = { left, top: (height - h * scale) / 2, width: w * scale, height: h * scale }
    left += w * scale + FOLD
    return place
  })
  return { places, width, height }
}
