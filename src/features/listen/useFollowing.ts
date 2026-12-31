import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { offsetsToRange } from '../quotes/quotes.ts'
import { buildSegments, type Segment } from '../tts/segments.ts'
import { sentenceHighlight, wordHighlight } from '../tts/speechFade.ts'
import { align, bare, lastAt } from './align.ts'
import { listener, useListener, type Place, type Recording } from './listener.ts'
import type { Timings } from './timings.ts'

type Point = { block: number; offset: number }

interface Said extends Place {
  end: number
}

/** A word on the page that's said in the recording. */
interface Placed {
  /** Which of the words said. */
  said: number
  block: number
  start: number
  end: number
  /** Which sentence of the page it's in, or -1. */
  sentence: number
}

/** Words said beyond a page's last (or before its first) that don't yet mean it has been left. */
const SLACK = 8

function wordsOn(content: HTMLElement): Omit<Placed, 'said' | 'sentence'>[] {
  return [...content.children].flatMap((el, block) =>
    [...(el.textContent ?? '').matchAll(/\S+/g)].map((m) => ({
      block,
      start: m.index,
      end: m.index + m[0].length,
    })),
  )
}

/**
 * Marks the sentence and word of a page as a recording says them, and plays it from a place on the
 * page. The page may hold only a part of the recording, as a chapter does.
 */
export function useFollowing(
  contentRef: RefObject<HTMLElement | null>,
  html: string,
  options: {
    recording: Recording | null
    timings: Timings | null
    lang?: string
    /** A new sentence began: keep it on screen. */
    onSentence?: (sentence: Segment) => void
    /** What's said has passed the page's end (1), or is before its start (-1). */
    onLeave?: (way: 1 | -1) => void
  },
) {
  const { recording, timings, lang } = options
  const { recording: current, playing } = useListener()
  const id = recording?.id
  const on = id !== undefined && current?.id === id

  const latest = useRef(options)
  useLayoutEffect(() => {
    latest.current = options
  })

  const spoken = useMemo(() => {
    const said: Said[] = []
    const words: string[] = []
    const from: number[] = []
    timings?.parts.forEach((part, track) => {
      from.push(said.length)
      for (const [text, start, end] of part.words) {
        said.push({ track, seconds: start, end })
        words.push(bare(text))
      }
    })
    return { said, words, from }
  }, [timings])

  const page = useRef<{ placed: Placed[]; sentences: Segment[] }>({ placed: [], sentences: [] })
  /** The word and sentence marked now. */
  const shown = useRef({ word: -1, sentence: -1 })
  /** The way to where it's being said, while pages turn to get there. */
  const leaving = useRef<1 | -1 | null>(null)
  const inside = useRef(false)
  /** Opened while it was on: go to where it is. */
  const joining = useRef(true)

  const clear = () => {
    shown.current = { word: -1, sentence: -1 }
    sentenceHighlight.clear()
    wordHighlight.clear()
  }

  const follow = useRef(() => {})
  useLayoutEffect(() => {
    follow.current = () => {
      const content = contentRef.current
      const { placed, sentences } = page.current
      if (!content || !id || !listener.isOn(id) || !spoken.said.length || !html) return
      const { track } = listener.get()
      const first = spoken.from[track] ?? 0
      const said =
        first +
        lastAt(
          spoken.said.slice(first, spoken.from[track + 1]),
          listener.exactly() + 0.05,
          (w) => w.seconds,
        )
      const way = !placed.length
        ? leaving.current
        : said > placed.at(-1)!.said + SLACK
          ? 1
          : said < placed[0].said - SLACK
            ? -1
            : null
      if (way) {
        if (inside.current || joining.current || leaving.current === way) {
          inside.current = joining.current = false
          leaving.current = way
          latest.current.onLeave?.(way)
        } else if (shown.current.word >= 0) clear()
        return
      }
      if (!placed.length) return
      inside.current = true
      joining.current = false
      leaving.current = null
      const at = lastAt(placed, said, (w) => w.said)
      const word = placed[at]
      if (!word || shown.current.word === at) return
      shown.current.word = at
      if (word.sentence !== shown.current.sentence) {
        shown.current.sentence = word.sentence
        const s = sentences[word.sentence]
        sentenceHighlight.show(
          s
            ? () =>
                offsetsToRange(content, {
                  start: { block: s.block, offset: s.start },
                  end: { block: s.block, offset: s.end },
                })
            : null,
        )
        if (s) latest.current.onSentence?.(s)
      }
      wordHighlight.show(
        latest.current.timings?.exact
          ? () =>
              offsetsToRange(content, {
                start: { block: word.block, offset: word.start },
                end: { block: word.block, offset: word.end },
              })
          : null,
      )
    }
  })

  // Another page, or its words have come: find them among those said.
  useEffect(() => {
    const content = contentRef.current
    page.current = { placed: [], sentences: [] }
    inside.current = false
    if (!content || !html || !spoken.said.length) return
    const words = wordsOn(content)
    const found = align(
      words.map((w) => bare((content.children[w.block].textContent ?? '').slice(w.start, w.end))),
      spoken.words,
    )
    const sentences = buildSegments(content, lang)
    let s = 0
    const placed = words.flatMap((w, i): Placed[] => {
      if (found[i] < 0) return []
      const past = (x: Segment) => x.block < w.block || (x.block === w.block && x.end <= w.start)
      while (s < sentences.length && past(sentences[s])) s++
      const here = sentences[s]?.block === w.block && sentences[s].start < w.end
      return [{ ...w, said: found[i], sentence: here ? s : -1 }]
    })
    page.current = { placed, sentences }
    clear()
    follow.current()
  }, [contentRef, html, spoken, lang])

  // Followed on every frame while it plays, and when it's moved while it doesn't.
  useEffect(() => {
    if (!on) return
    const unsubscribe = listener.subscribeTime(() => follow.current())
    let frame = 0
    const each = () => {
      follow.current()
      frame = requestAnimationFrame(each)
    }
    if (playing) each()
    return () => {
      unsubscribe()
      cancelAnimationFrame(frame)
    }
  }, [on, playing])
  useEffect(() => {
    if (!on) return
    return () => {
      shown.current = { word: -1, sentence: -1 }
      sentenceHighlight.show(null)
      wordHighlight.show(null)
    }
  }, [on])
  useEffect(() => clear, [])

  return {
    on,
    /** Plays from the first word said at or after a point on the page. */
    playFrom: (at: Point) => {
      if (!recording) return
      const { placed } = page.current
      const word = placed.find(
        (w) => w.block > at.block || (w.block === at.block && w.end > at.offset),
      )
      const said = word && spoken.said[word.said]
      inside.current = false
      leaving.current = null
      joining.current = false
      // From the very beginning, with any music before the first word.
      const start = said && (word.said === 0 ? 0 : said.seconds)
      void listener.play(recording, said && { track: said.track, seconds: start! })
    },
  }
}

/** The point in the text under the pointer. */
export function pointUnder(content: HTMLElement, x: number, y: number): Point | null {
  const caret = document.caretPositionFromPoint?.(x, y)
  const node = caret?.offsetNode
  if (!caret || !node || !content.contains(node)) return null
  let el: Node = node
  while (el.parentNode && el.parentNode !== content) el = el.parentNode
  const block = [...content.children].indexOf(el as Element)
  if (block < 0) return null
  const range = document.createRange()
  range.setStart(el, 0)
  range.setEnd(node, caret.offset)
  return { block, offset: range.toString().length }
}
