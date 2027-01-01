// Reading position as a text anchor (top-level block index + character offset), so the same
// spot survives switching between scroll and paged modes, font changes and window resizes.

export type Anchor = { block: number; offset: number }

const textLength = (el: Element) => Math.max(1, (el.textContent ?? '').length)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Where an element is drawn. One without a box of its own is where its contents are. */
function rectsOf(el: Element): DOMRect[] {
  const own = [...el.getClientRects()]
  if (own.length > 0) return own
  const range = document.createRange()
  range.selectNodeContents(el)
  return [...range.getClientRects()]
}

/** From the top of an element to its foot, or undefined when it isn't drawn. */
function extent(el: Element): { top: number; bottom: number } | undefined {
  const rects = rectsOf(el)
  if (rects.length === 0) return undefined
  return {
    top: Math.min(...rects.map((r) => r.top)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  }
}

// ---- Scroll mode (window scrolls) --------------------------------------------------------------

/** A paragraph, a heading or a row of a table, and where its text starts in the block it's in. */
type Piece = { el: Element; start: number }

const STACKED =
  /^(block|flow-root|list-item|flex|grid|contents|table|table-(row|header|footer)-group|table-row)$/

/** A block may hold a whole chapter: what it's made of, from the top down. */
function piecesOf(el: Element, start = 0): Piece[] {
  const pieces: Piece[] = []
  let at = start
  for (const node of el.childNodes) {
    if (node.nodeType === 1 && STACKED.test(getComputedStyle(node as Element).display))
      pieces.push(...piecesOf(node as Element, at))
    at += (node.textContent ?? '').length
  }
  return pieces.length > 0 ? pieces : [{ el, start }]
}

export function readScrollAnchor(content: HTMLElement, topInset: number): Anchor {
  const blocks = content.children
  for (let i = 0; i < blocks.length; i++) {
    const whole = extent(blocks[i])
    if (!whole || whole.bottom <= topInset) continue
    if (whole.top >= topInset) return { block: i, offset: 0 }
    for (const { el, start } of piecesOf(blocks[i])) {
      const r = extent(el)
      if (!r || r.bottom <= topInset) continue
      const fraction = clamp((topInset - r.top) / (r.bottom - r.top), 0, 1)
      return { block: i, offset: start + Math.round(fraction * textLength(el)) }
    }
    return { block: i, offset: textLength(blocks[i]) }
  }
  return { block: Math.max(0, blocks.length - 1), offset: 0 }
}

export function scrollToAnchor(content: HTMLElement, anchor: Anchor, topInset: number) {
  const block = content.children[anchor.block]
  const whole = block && extent(block)
  if (!whole) return window.scrollTo({ top: 0, behavior: 'instant' })
  let top = whole.top
  if (anchor.offset > 0) {
    const drawn = piecesOf(block).filter((p) => extent(p.el))
    const piece = drawn.findLast((p) => p.start <= anchor.offset) ?? drawn[0]
    const r = piece && extent(piece.el)
    if (r) {
      const fraction = clamp((anchor.offset - piece.start) / textLength(piece.el), 0, 1)
      top = r.top + fraction * (r.bottom - r.top)
    }
  }
  window.scrollTo({ top: Math.max(0, window.scrollY + top - topInset), behavior: 'instant' })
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
    const rects = rectsOf(blocks[i])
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
  const rects = rectsOf(el)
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
  while (last && !rectsOf(last).length) last = last.previousElementSibling
  const rects = last ? rectsOf(last) : []
  if (rects.length === 0) return 1
  const left = rects[rects.length - 1].left - content.getBoundingClientRect().left
  const columns = Math.floor((left + 2) / columnStep) + 1
  return Math.max(1, Math.ceil(columns / columnsPerPage))
}

function pageOfRect(content: HTMLElement, rect: DOMRect, step: number): number {
  const left = rect.left - content.getBoundingClientRect().left
  return Math.max(0, Math.floor((left + 2) / step))
}
