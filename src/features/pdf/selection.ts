// Selecting in a PDF's text layers. The words are placed one by one, and between them is nothing
// a selection can hold on to, so it would leap to the end of the page as the pointer crosses a
// gap. As in pdf.js's own viewer (TextLayerBuilder, Apache-2.0), an element that fills the gaps
// is put right after the selection's moving end while it's being dragged.

import type { PagePoint } from './documentText.ts'

/** The text layers on screen, by page: an element for each run of the page's text. */
export type Layers = Map<number, HTMLElement[]>

const fillers = new Map<HTMLElement, HTMLElement>()
let listening: AbortController | undefined

/** Keep selections steady in a text layer. Returns what undoes it. */
export function steadySelection(layer: HTMLElement): () => void {
  const filler = document.createElement('div')
  filler.className = 'end-of-text'
  layer.append(filler)
  fillers.set(layer, filler)
  const onDown = () => layer.classList.add('selecting')
  layer.addEventListener('mousedown', onDown)
  listening ??= listen()
  return () => {
    layer.removeEventListener('mousedown', onDown)
    fillers.delete(layer)
    filler.remove()
    if (fillers.size) return
    listening?.abort()
    listening = undefined
  }
}

function reset(filler: HTMLElement, layer: HTMLElement) {
  if (layer.lastChild !== filler) layer.append(filler)
  filler.style.userSelect = ''
  layer.classList.remove('selecting')
}

function listen(): AbortController {
  const controller = new AbortController()
  const { signal } = controller
  let down = false
  let before: Range | undefined
  const release = () => {
    down = false
    fillers.forEach(reset)
  }
  document.addEventListener('pointerdown', () => (down = true), { signal })
  document.addEventListener('pointerup', release, { signal })
  window.addEventListener('blur', release, { signal })
  document.addEventListener('keyup', () => !down && release(), { signal })
  document.addEventListener(
    'selectionchange',
    () => {
      const selection = document.getSelection()
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null
      for (const [layer, filler] of fillers) {
        if (range && (down || !range.collapsed) && range.intersectsNode(layer))
          layer.classList.add('selecting')
        else reset(filler, layer)
      }
      // Only a drag has a gap to cross. Firefox holds on to its selection by itself.
      if (!range || !down || /firefox/i.test(navigator.userAgent)) return
      const startMoves =
        before !== undefined &&
        (range.compareBoundaryPoints(Range.END_TO_END, before) === 0 ||
          range.compareBoundaryPoints(Range.START_TO_END, before) === 0)
      before = range.cloneRange()
      const node = startMoves ? range.startContainer : range.endContainer
      const end = node instanceof Element ? node : node.parentElement
      const layer = end?.parentElement
      const filler = layer && fillers.get(layer)
      if (!end || !filler || end === filler) return
      filler.style.userSelect = 'text'
      layer.insertBefore(filler, startMoves ? end : end.nextSibling)
    },
    { signal },
  )
  return controller
}

/** Where a selection starts and ends among the pages' runs, or null when it has none. */
export function selectedPoints(
  layers: Layers,
  range: Range,
): { from: PagePoint; to: PagePoint } | null {
  let from: PagePoint | null = null
  let to: PagePoint | null = null
  for (const page of [...layers.keys()].toSorted((a, b) => a - b)) {
    layers.get(page)!.forEach((el, run) => {
      const text = el.firstChild
      if (!text || !el.isConnected || !range.intersectsNode(text)) return
      from ??= { page, run, offset: text === range.startContainer ? range.startOffset : 0 }
      const length = text.textContent!.length
      to = { page, run, offset: text === range.endContainer ? range.endOffset : length }
    })
  }
  return from && to && { from, to }
}
