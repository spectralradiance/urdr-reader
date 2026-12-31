import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { extractPages } from '../../books/pdfReflow.ts'
import type { BookManifest } from '../../books/types.ts'
import { knownLanguage, shortTitle } from '../../lib/format.ts'
import { cleanQuoteText } from '../quotes/quotes.ts'
import type { Selected } from '../reader/SelectionToolbar.tsx'
import { blockOffset, segmentsFrom, type Segment } from '../tts/segments.ts'
import { speaker } from '../tts/speaker.ts'
import { sentenceHighlight, wordHighlight } from '../tts/speechFade.ts'
import { useSpeechControls } from '../tts/useSpeech.ts'
import {
  documentText,
  inText,
  inTextView,
  onPages,
  passage,
  runHeight,
  segmentFrom,
  type DocumentText,
  type PagePoint,
} from './documentText.ts'
import { selectedPoints, type Layers } from './selection.ts'

const NO_TEXT = 'This PDF is scanned pages without a text layer, so it can’t be read aloud.'

/**
 * The text of a PDF shown as pages: read aloud, with the sentence marked on the page, and what a
 * selection says. The whole document's text is gathered when it's first needed.
 */
export function usePdfText({
  book,
  doc,
  layers,
  place,
  reveal,
}: {
  book: BookManifest
  doc: PDFDocumentProxy | null
  layers: RefObject<Layers>
  /** What's at the top of the screen: a page, and how far down it, from 0 to 1. */
  place: () => { page: number; down: number }
  /** Bring part of a page on screen, `top` to `bottom` of it, unless it is. */
  reveal: (page: number, top: number, bottom: number) => void
}) {
  const lang = knownLanguage(book.language)
  /** Reading aloud: getting the text ready (as a percentage), or its controls showing. */
  const [preparing, setPreparing] = useState<number | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const gathered = useRef<{ doc: PDFDocumentProxy; text: Promise<DocumentText> } | null>(null)
  const loaded = useRef<DocumentText | null>(null)
  const closing = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    closing.current = controller
    return () => {
      controller.abort()
      gathered.current = null
    }
  }, [])
  const gather = (): Promise<DocumentText> => {
    if (!doc) return Promise.reject(new Error('The PDF is still opening'))
    if (gathered.current?.doc === doc) return gathered.current.text
    const progress = (done: number, total: number) =>
      setPreparing((shown) => (shown === null ? null : Math.round((done / total) * 100)))
    const text = extractPages(doc, progress, closing.current?.signal).then(
      (pages) => (loaded.current = documentText(pages, lang)),
    )
    gathered.current = { doc, text }
    // Tried again the next time it's needed.
    text.catch(() => (gathered.current = null))
    return text
  }

  // ---- Marking what is said ----------------------------------------------------------------

  const said = useRef<Segment | null>(null)
  const find = (block: number, start: number, end: number) => () => {
    const text = loaded.current
    if (!text) return null
    return onPages(text, block, start, end).flatMap((part) => {
      const node = layers.current.get(part.page)?.[part.run]?.firstChild
      if (!node) return []
      const range = document.createRange()
      range.setStart(node, part.start)
      range.setEnd(node, part.end)
      return range
    })
  }
  /** The page last followed to. In between, the reader is free to look elsewhere. */
  const followed = useRef(-1)
  const follow = (block: number, start: number, end: number, always: boolean) => {
    const text = loaded.current
    const [part] = text ? onPages(text, block, start, end) : []
    if (!text || !part || (!always && part.page === followed.current)) return
    followed.current = part.page
    reveal(part.page, ...runHeight(text, part.page, part.run))
  }

  const speech = useSpeechControls({
    lang,
    title: shortTitle(book.title),
    onSegment: (seg) => {
      said.current = seg
      sentenceHighlight.show(find(seg.block, seg.start, seg.end))
      wordHighlight.show(null)
      follow(seg.block, seg.start, seg.end, true)
    },
    onWord: (seg, start, end) => {
      const raw = loaded.current?.blocks[seg.block]?.text.slice(seg.start, seg.end) ?? ''
      const from = seg.start + blockOffset(raw, start)
      const to = seg.start + blockOffset(raw, end)
      wordHighlight.show(find(seg.block, from, to))
      // A sentence can go on over the page.
      follow(seg.block, from, to, false)
    },
  })

  /** A page's text layer was drawn: what's being said may be on it. */
  const onLayer = (page: number) => {
    const seg = said.current
    if (!seg || !loaded.current) return
    if (onPages(loaded.current, seg.block, seg.start, seg.end).some((p) => p.page === page))
      sentenceHighlight.show(find(seg.block, seg.start, seg.end))
  }

  // ---- Reading aloud -----------------------------------------------------------------------

  const stop = () => {
    said.current = null
    setPreparing(null)
    setSpeaking(false)
    speech.close()
  }

  /** Bumped when reading is asked for or stopped, so an earlier start still loading gives way. */
  const asked = useRef(0)
  const start = async (from: (text: DocumentText) => { segments: Segment[]; index: number }) => {
    const ask = ++asked.current
    speech.pause()
    setNotice(null)
    setPreparing(0)
    try {
      const text = await gather()
      if (ask !== asked.current || closing.current?.signal.aborted) return
      const { segments, index } = from(text)
      if (index < 0 || index >= segments.length) {
        stop()
        setNotice(text.segments.length ? 'There’s no text to read from here on.' : NO_TEXT)
        return
      }
      setSpeaking(true)
      speaker.load(segments, index)
      speaker.play(index)
    } catch (e) {
      if ((e as Error).name === 'AbortError' || ask !== asked.current) return
      stop()
      setNotice(`Couldn’t get the text: ${(e as Error).message}`)
    } finally {
      if (ask === asked.current) setPreparing(null)
    }
  }

  const readFrom = (point: PagePoint) =>
    start((text) => {
      const at = inText(text, point, 'start')
      if (!at) return { segments: text.segments, index: -1 }
      return segmentsFrom(text.segments, { textOf: (b) => text.blocks[b].text }, at)
    })

  const toggle = () => {
    if (speaking || preparing !== null) {
      asked.current++
      stop()
    } else {
      const { page, down } = place()
      void start((text) => ({ segments: text.segments, index: segmentFrom(text, page, down) }))
    }
  }

  // ---- Selecting ---------------------------------------------------------------------------

  const select = (range: Range, raw: string): Selected | null => {
    const points = selectedPoints(layers.current, range)
    if (!points) return null
    // Ready by the time one of the buttons is pressed.
    const found = gather().then((text) => ({
      text,
      passage: passage(text, points.from, points.to),
    }))
    found.catch(() => {})
    return {
      // Text the paragraphs leave out, such as a footer, is taken as it's on the page.
      text: async () =>
        (await found).passage?.text ??
        cleanQuoteText(raw.replace(/(\p{Ll})-\n(?=\p{Ll})/gu, '$1').replace(/\n/g, ' ')),
      source: `p. ${points.from.page + 1}`,
      place: async () => {
        const at = inTextView((await found).text.pages, book.toc, points.from, points.to)
        if (!at) throw new Error('Nowhere to keep this')
        return at
      },
      readAloud: speech.supported ? () => void readFrom(points.from) : undefined,
    }
  }

  return {
    speech,
    speaking,
    preparing,
    toggle,
    select,
    onLayer,
    notice,
    clearNotice: () => setNotice(null),
  }
}
