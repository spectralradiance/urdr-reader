import { parseHTML } from 'linkedom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readScrollAnchor, scrollToAnchor } from './position.ts'

/** A page 20 high for each line: `h` is an element's height, and none means it has no box. */
function page(html: string) {
  const { document } = parseHTML(`<html><body><div id="text">${html}</div></body></html>`)
  const content = document.getElementById('text') as unknown as HTMLElement
  let y = 0
  const tops = new Map<Element, [number, number]>()
  const place = (el: Element) => {
    const top = y
    for (const child of el.children) place(child)
    y = Math.max(y, top + Number(el.getAttribute('h') ?? 0))
    tops.set(el, [top, y])
  }
  place(content)
  const win = { scrollY: 0, scrollTo: ({ top }: { top: number }) => void (win.scrollY = top) }
  const rects = (el: Element) => {
    const [top, bottom] = tops.get(el)!
    return bottom > top ? [{ top: top - win.scrollY, bottom: bottom - win.scrollY }] : []
  }
  for (const el of tops.keys())
    el.getClientRects = () =>
      (el.hasAttribute('boxless') ? [] : rects(el)) as unknown as DOMRectList
  vi.stubGlobal('window', win)
  vi.stubGlobal('getComputedStyle', (el: Element) => ({
    display: el.tagName === 'A' ? 'inline' : el.hasAttribute('boxless') ? 'contents' : 'block',
  }))
  vi.stubGlobal('document', {
    createRange: () => {
      let inside: Element
      return {
        selectNodeContents: (el: Element) => (inside = el),
        getClientRects: () => rects(inside),
      }
    },
  })
  return { content, win }
}

beforeEach(() => void vi.unstubAllGlobals())
afterEach(() => void vi.unstubAllGlobals())

const paragraphs = (n: number) => `<p h="100">${'x'.repeat(50)}</p>`.repeat(n)

it('finds its place in a block that has no box of its own, as a list of contents can be', () => {
  const { content, win } = page(
    `<p h="100">before</p><div boxless>${paragraphs(4)}</div><p h="100">after</p>`,
  )
  win.scrollY = 250
  const anchor = readScrollAnchor(content, 0)
  expect(anchor).toEqual({ block: 1, offset: 75 })
  win.scrollY = 0
  scrollToAnchor(content, anchor, 0)
  expect(win.scrollY).toBe(250)
})

it('goes by the paragraphs of a long block, however much room the rest of it takes', () => {
  const { content, win } = page(`<div><div h="1000"></div>${paragraphs(4)}</div>`)
  win.scrollY = 1150
  const anchor = readScrollAnchor(content, 0)
  expect(anchor).toEqual({ block: 0, offset: 75 })
  win.scrollY = 0
  scrollToAnchor(content, anchor, 0)
  expect(win.scrollY).toBe(1150)
})

it('keeps the place in a plain paragraph, and below a bar', () => {
  const { content, win } = page(paragraphs(3))
  win.scrollY = 150
  const anchor = readScrollAnchor(content, 20)
  win.scrollY = 0
  scrollToAnchor(content, anchor, 20)
  expect(anchor).toEqual({ block: 1, offset: 35 })
  expect(win.scrollY).toBe(150)
})
