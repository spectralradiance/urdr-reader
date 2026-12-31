// Reading position as a text anchor (top-level block index + character offset), so the same
// spot survives switching between scroll and paged modes, font changes and window resizes.

export type Anchor = { block: number; offset: number }

const textLength = (el: Element) => Math.max(1, (el.textContent ?? '').length)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

// ---- Scroll mode (window scrolls) --------------------------------------------------------------

export function readScrollAnchor(content: HTMLElement, topInset: number): Anchor {
  const blocks = content.children
  for (let i = 0; i < blocks.length; i++) {
    const r = blocks[i].getBoundingClientRect()
    if (r.bottom > topInset) {
      const fraction = r.height > 0 ? clamp((topInset - r.top) / r.height, 0, 1) : 0
      return { block: i, offset: Math.round(fraction * textLength(blocks[i])) }
    }
  }
  return { block: Math.max(0, blocks.length - 1), offset: 0 }
}

export function scrollToAnchor(content: HTMLElement, anchor: Anchor, topInset: number) {
  const el = content.children[anchor.block]
  if (!el) return window.scrollTo({ top: 0, behavior: 'instant' })
  const r = el.getBoundingClientRect()
  const y = window.scrollY + r.top + (anchor.offset / textLength(el)) * r.height - topInset
  window.scrollTo({ top: Math.max(0, y), behavior: 'instant' })
}

export function scrollToElement(el: Element, topInset: number) {
  const y = window.scrollY + el.getBoundingClientRect().top - topInset
  window.scrollTo({ top: Math.max(0, y), behavior: 'instant' })
}

// ---- Paged mode (CSS columns, shifted with translateX inside a clipping viewport) -------------
// Column positions are measured from the content box's left edge, which moves with the transform.

/** Where a page starts: its first block, and the character of it the page opens on. */
export function readPagedAnchor(
  content: HTMLElement,
  page: number,
  step: number,
  width: number,
): Anchor {
  const origin = content.getBoundingClientRect().left
  const start = page * step
  const end = start + width
  const blocks = content.children
  for (let i = 0; i < blocks.length; i++) {
    const rects = [...blocks[i].getClientRects()]
    const visible = rects.findIndex(
      (r) => r.right - origin > start + 1 && r.left - origin < end - 1 && r.height > 0,
    )
    if (visible < 0) continue
    if (visible === 0) return { block: i, offset: 0 }
    const rectAt = characters(blocks[i])
    let lo = 0
    let hi = textLength(blocks[i])
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      const rect = rectAt(mid)
      if (!rect || pageOfRect(content, rect, step) >= page) hi = mid
      else lo = mid + 1
    }
    return { block: i, offset: lo }
  }
  return { block: 0, offset: 0 }
}

/** Which page (0-based) holds the anchor, given the distance between page starts. */
export function pageOfAnchor(content: HTMLElement, anchor: Anchor, step: number): number {
  const el = content.children[anchor.block]
  if (!el) return 0
  const rects = el.getClientRects()
  if (rects.length === 0) return 0
  const rect = anchor.offset > 0 ? characters(el)(anchor.offset) : rects[0]
  return pageOfRect(content, rect ?? rects[rects.length - 1], step)
}

/** Finds where a character of a block is drawn, or the next one that is: spaces may not be. */
function characters(block: Element): (offset: number) => DOMRect | undefined {
  const nodes: { node: Text; start: number }[] = []
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  let length = 0
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    nodes.push({ node: n, start: length })
    length += n.data.length
  }
  const range = document.createRange()
  return (offset) => {
    for (const { node, start } of nodes) {
      for (let at = Math.max(0, offset - start); at < node.data.length; at++) {
        range.setStart(node, at)
        range.setEnd(node, at + 1)
        const rect = [...range.getClientRects()].find((r) => r.width > 0)
        if (rect) return rect
        // A whole run out of sight, such as a page number: on to the next.
        if (at === Math.max(0, offset - start)) {
          range.setEnd(node, node.data.length)
          if (![...range.getClientRects()].some((r) => r.width > 0)) break
        }
      }
    }
    return undefined
  }
}

/** The page holding an element, or a text range (a sentence being read aloud). */
export function pageOfElement(content: HTMLElement, el: Element | Range, step: number): number {
  return pageOfRect(content, el.getBoundingClientRect(), step)
}

/** Total pages: find the column holding the end of the last block. */
export function countPages(
  content: HTMLElement,
  columnStep: number,
  columnsPerPage: number,
): number {
  let last = content.lastElementChild
  while (last && !last.getClientRects().length) last = last.previousElementSibling
  const rects = last ? [...last.getClientRects()] : []
  if (rects.length === 0) return 1
  const left = rects[rects.length - 1].left - content.getBoundingClientRect().left
  const columns = Math.floor((left + 2) / columnStep) + 1
  return Math.max(1, Math.ceil(columns / columnsPerPage))
}

function pageOfRect(content: HTMLElement, rect: DOMRect, step: number): number {
  const left = rect.left - content.getBoundingClientRect().left
  return Math.max(0, Math.floor((left + 2) / step))
}
