import { Check, Copy, Headphones, NotebookPen, Quote as QuoteIcon } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { BookManifest } from '../../books/types.ts'
import { db, type Quote } from '../../db/db.ts'
import { tabsHeight } from '../../ui/tabs.ts'
import { isTouch, scaled } from '../../ui/touch.ts'
import { shellTop } from './focus.ts'
import { cleanQuoteText, quoteWithCitation } from '../quotes/quotes.ts'

/** What a page makes of a selection on it. */
export type Selected = {
  /** The text, tidied. */
  text: () => string | Promise<string>
  /** Where it is, as copying cites it: a chapter's title, or a page. */
  source: string
  /** Where a saved quote opens. */
  place: () => Place | Promise<Place>
  /** Reads on from where the selection starts; left out where nothing can speak. */
  readAloud?: () => void
  /** There's a recording, and it's what `readAloud` plays. */
  recorded?: boolean
}
type Place = Pick<Quote, 'chapterIndex' | 'chapterTitle' | 'start' | 'end'>

type Pending = { selected: Selected; rect: DOMRect }

const MAX_QUOTE_CHARS = 4000

/** Floating actions for a text selection in the reader: save as quote, note it, hear it, or copy it. */
export function SelectionToolbar({
  contentRef,
  book,
  select,
  onNote,
}: {
  contentRef: RefObject<HTMLElement | null>
  book: BookManifest
  /** Looks up a selection inside `contentRef`; null when it can't be used. */
  select: (range: Range, text: string) => Selected | null
  /** Copies the selection into the notes beside the page. */
  onNote: (text: string, source: string) => void
}) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [done, setDone] = useState<'saved' | 'copied' | 'failed' | null>(null)
  const latest = useRef(select)
  useEffect(() => {
    latest.current = select
  })

  useEffect(() => {
    let timer: number | undefined
    const read = () => {
      const content = contentRef.current
      const sel = window.getSelection()
      if (!content || !sel || sel.isCollapsed || sel.rangeCount === 0) return setPending(null)
      const range = sel.getRangeAt(0)
      if (!content.contains(range.commonAncestorContainer)) return setPending(null)
      const text = cleanQuoteText(sel.toString())
      if (text.length < 3 || text.length > MAX_QUOTE_CHARS) return setPending(null)
      const selected = latest.current(range, text)
      if (!selected) return setPending(null)
      setDone(null)
      setPending({ rect: range.getBoundingClientRect(), selected })
    }
    const onChange = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(read, 200)
    }
    document.addEventListener('selectionchange', onChange)
    // Caught on the way down, as a scrolling part of the page doesn't pass it on.
    window.addEventListener('scroll', onChange, { passive: true, capture: true })
    return () => {
      document.removeEventListener('selectionchange', onChange)
      window.removeEventListener('scroll', onChange, { capture: true })
      window.clearTimeout(timer)
    }
  }, [contentRef])

  // Brief confirmation, then clear the selection.
  useEffect(() => {
    if (!done) return
    const t = window.setTimeout(() => {
      window.getSelection()?.removeAllRanges()
      setPending(null)
      setDone(null)
    }, 1200)
    return () => window.clearTimeout(t)
  }, [done])

  if (!pending) return null

  const { selected, rect } = pending
  const width = Math.min(scaled(336), window.innerWidth - 16)
  const left = Math.min(
    Math.max(8, rect.left + rect.width / 2 - width / 2),
    window.innerWidth - width - 8,
  )
  // Above the selection when there's room (clear of the top bar), otherwise below it. On a touch
  // screen always below: the system's own menu is above, and the selection's handles hang under it.
  const top =
    !isTouch() && rect.top > Math.max(tabsHeight(), shellTop()) + 120
      ? rect.top - 52
      : Math.min(rect.bottom + (isTouch() ? 36 : 12), window.innerHeight - scaled(120))

  const about = {
    bookId: book.id,
    bookTitle: book.title,
    authors: book.authors,
    ebookNo: book.source.name === 'Project Gutenberg' ? book.source.ebookNo : undefined,
  }
  const save = async () => {
    const text = await selected.text()
    const place = await selected.place()
    await db.quotes.put({
      id: crypto.randomUUID(),
      ...about,
      ...place,
      text,
      createdAt: Date.now(),
    })
    setDone('saved')
  }
  const copy = async () => {
    const text = await selected.text()
    await navigator.clipboard.writeText(
      quoteWithCitation({ ...about, chapterTitle: selected.source, text }),
    )
    setDone('copied')
  }
  const noteDown = async () => onNote(await selected.text(), selected.source)
  const attempt = (action: () => Promise<void>) => void action().catch(() => setDone('failed'))

  /** Clears the selection, which would cover the sentence being spoken, and goes on. */
  const leave = (next: () => void) => () => {
    window.getSelection()?.removeAllRanges()
    setPending(null)
    next()
  }

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- the handlers only keep the text selection alive; the buttons inside are the focusable controls
    <div
      role="toolbar"
      aria-label="Selected text"
      className="fixed z-40 flex items-center gap-1 rounded-full border border-border bg-surface p-1 text-sm shadow-lg"
      style={{ top, left, width }}
      // Keep the selection alive while clicking the toolbar.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => e.stopPropagation()}
    >
      {done ? (
        <span className="flex flex-1 items-center justify-center gap-2 py-1.5 text-accent">
          {done !== 'failed' && <Check className="size-4" aria-hidden />}{' '}
          {
            {
              saved: 'Quote saved',
              copied: 'Copied with citation',
              failed: 'That didn’t work',
            }[done]
          }
        </span>
      ) : (
        <>
          <button
            type="button"
            onClick={() => attempt(save)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-accent py-1.5 font-medium text-accent-fg"
          >
            <QuoteIcon className="size-4" aria-hidden /> Save quote
          </button>
          <button
            type="button"
            onClick={leave(() => void noteDown())}
            className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
            aria-label="Add to notes"
            title="Add to notes"
          >
            <NotebookPen className="size-4" aria-hidden />
          </button>
          {selected.readAloud && (
            <button
              type="button"
              onClick={leave(selected.readAloud)}
              className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
              aria-label={selected.recorded ? 'Listen from here' : 'Read selection aloud'}
              title={selected.recorded ? 'Listen from here' : 'Read aloud'}
            >
              <Headphones className="size-4" aria-hidden />
            </button>
          )}
          <button
            type="button"
            onClick={() => attempt(copy)}
            className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
            aria-label="Copy with citation"
            title="Copy with citation"
          >
            <Copy className="size-4" aria-hidden />
          </button>
        </>
      )}
    </div>
  )
}
