import { useQueryClient } from '@tanstack/react-query'
import {
  AlignLeft,
  ArrowLeft,
  BookOpen,
  Headphones,
  List,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  NotebookPen,
  Plus,
  ScrollText,
  Sun,
} from 'lucide-react'
import type { PDFDocumentProxy, RenderTask, TextLayer } from 'pdfjs-dist'
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react'
import { Link, useNavigate } from 'react-router'
import { originalFile } from '../../books/local.ts'
import { loadPdfjs, openPdf } from '../../books/pdf.ts'
import { ensureReflow, NoTextError, setPdfView } from '../../books/pdfReflow.ts'
import type { BookManifest, PdfInfo } from '../../books/types.ts'
import type { ReadingPosition } from '../../db/db.ts'
import { shortTitle } from '../../lib/format.ts'
import { ErrorNote, Spinner } from '../../ui/AppShell.tsx'
import { MiniPlayer } from '../music/MiniPlayer.tsx'
import { ReaderMusicButton } from '../music/ReaderMusic.tsx'
import { useFullScreen } from '../../ui/fullScreen.ts'
import { NewTabButton, TabStrip } from '../../ui/TabStrip.tsx'
import { isTyping } from '../../ui/typing.ts'
import { NotesPanel } from '../notes/LazyNotesPanel.tsx'
import { notesPanel, passageNote, useNotesPanel, useNotesWidth } from '../notes/panel.ts'
import { BookmarkButton } from '../reader/BookmarkButton.tsx'
import { bookHome } from '../reader/bookHome.ts'
import { focus, useFocused } from '../reader/focus.ts'
import { PageControls } from '../reader/PageControls.tsx'
import { savePlace, usePlaceFromElsewhere } from '../reader/place.ts'
import { SelectionToolbar } from '../reader/SelectionToolbar.tsx'
import { switchPdfTheme, useAppDark, useSettings, type Palette } from '../reader/settings.ts'
import { Sheet } from '../reader/Sheet.tsx'
import { usePageTurning } from '../reader/usePageTurning.ts'
import { drawPhotos, pictureQuads, type Quad } from './dark.ts'
import { GAP, pageAt, pageLayout, placeSpread, roomForTwo, spreadOf } from './layout.ts'
import { TocList } from '../reader/TocList.tsx'
import { SpeechPlayer } from '../tts/SpeechPlayer.tsx'
import { steadySelection, type Layers } from './selection.ts'
import './textLayer.css'
import { usePdfText } from './usePdfText.ts'

const MAX_FIT = 960
const ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3]
/** Pages this far outside the screen are drawn ahead, and dropped beyond it to free memory. */
const MARGIN = '1500px 0px'
/** What the read-aloud controls take at the foot. */
const SPEECH = 84

/** A PDF's pages as printed, to scroll through or turn. `page` is 0-based, from the URL. */
export function PdfReader({
  book,
  page,
  saved,
  poem,
}: {
  book: BookManifest & { pdf: PdfInfo }
  page: number
  saved: ReadingPosition | null
  /** Without a reader view, as every poem is. */
  poem: boolean
}) {
  const navigate = useNavigate()
  const notes = useNotesPanel()
  const notesWidth = useNotesWidth()
  const [settings, updateSettings] = useSettings()
  const appDark = useAppDark(settings.theme)
  const dark = settings.pdfTheme ? settings.pdfTheme === 'dark' : appDark
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<unknown>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [zoom, setZoom] = useState(1)
  const [current, setCurrent] = useState(page)
  const currentRef = useRef(page)
  const [panel, setPanel] = useState(false)
  const pages = book.pdf.pages

  // Open the stored file once; pdf.js works in its own worker.
  useEffect(() => {
    let cancelled = false
    let opened: PDFDocumentProxy | undefined
    originalFile(book.id)
      .then((blob) => {
        if (!blob) throw new Error('This PDF is no longer on this device')
        return blob.arrayBuffer()
      })
      .then(openPdf)
      .then((d) => {
        if (cancelled) return void d.loadingTask.destroy()
        opened = d
        setDoc(d)
      })
      .catch((e: unknown) => !cancelled && setError(e))
    return () => {
      cancelled = true
      void opened?.loadingTask.destroy()
    }
  }, [book.id])

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fitWidth = Math.max(200, Math.min(box.w - 24, MAX_FIT))
  const layout = pageLayout(book.pdf.sizes, fitWidth, zoom)

  // ---- Reading by the page: one or two whole pages at a time, which zooming makes larger ----
  const focused = useFocused() === book.id
  const paged = focused && settings.pdfMode === 'paged'
  const fullPage = paged && settings.fullPage
  /** Whether the bars are shown over a full page. */
  const [bars, setBars] = useState(false)
  const two = paged && settings.spread && roomForTwo(book.pdf.sizes, box)
  const shown = spreadOf(Math.min(current, pages - 1), pages, two)
  const atStart = shown[0] === 0
  const atEnd = shown.at(-1) === pages - 1
  const spread = (at: number[]) =>
    placeSpread(
      at.map((i) => book.pdf.sizes[i]),
      box,
      zoom,
    )

  // Go to the page in the URL: on open, and when the contents or the page box sends us there.
  // Scrolling also writes the URL, so only jump when it names a page we're not on.
  const placed = useRef(false)
  /** The page last opened at or saved. Showing it is no move to save. */
  const restingPage = useRef(page)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || !box.w || !doc) return
    if (placed.current && page === currentRef.current) return
    const resting = !placed.current || restingPage.current === page
    placed.current = true
    currentRef.current = page
    if (paged) {
      if (resting) restingPage.current = page
      // Turning writes the URL as well, so this can't be worked out from it while drawing.
      // oxlint-disable-next-line react/set-state-in-effect
      setCurrent(page)
      el.scrollTop = 0
      return
    }
    el.scrollTop = layout.tops[Math.min(page, pages - 1)] - GAP
    // Near the end, or with short pages, the one that counts as current can be another.
    if (resting) restingPage.current = pageAt(layout.tops, el.scrollTop, el.clientHeight)
    // layout.tops changes with zoom; zooming keeps the current page via the zoom handler.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [page, box.w > 0 && doc !== null])

  // Keep the page in view while zooming.
  const changeZoom = (next: number) => {
    const el = scroller.current
    const at = currentRef.current
    const offset = el ? (el.scrollTop - layout.tops[at]) / (layout.heights[at] || 1) : 0
    setZoom(next)
    requestAnimationFrame(() => {
      if (!el) return
      if (paged) {
        el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
        return
      }
      const after = pageLayout(book.pdf.sizes, fitWidth, next)
      el.scrollTop = after.tops[at] + offset * after.heights[at]
    })
  }

  // And when the pages change size, as they do with the window, the notes and the reader view.
  const before = useRef(layout)
  useLayoutEffect(() => {
    const el = scroller.current
    const { tops, heights } = before.current
    if (!el || !placed.current || paged) return
    const at = Math.max(
      0,
      tops.findLastIndex((top) => top <= el.scrollTop),
    )
    el.scrollTop = layout.tops[at] + ((el.scrollTop - tops[at]) / heights[at]) * layout.heights[at]
    // Zooming keeps the place by itself, above.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [fitWidth])
  useLayoutEffect(() => {
    before.current = layout
  })

  // Reading position: saved a moment after scrolling settles, and the URL kept in step.
  const saveTimer = useRef<number>(undefined)
  const placeAt = (at: number): ReadingPosition => ({
    bookId: book.id,
    chapterIndex: at,
    block: 0,
    offset: 0,
    percent: pages > 1 ? at / (pages - 1) : 1,
    updatedAt: Date.now(),
  })
  const moveTo = (p: number) => {
    currentRef.current = p
    if (p !== current) setCurrent(p)
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      const at = currentRef.current
      if (at !== restingPage.current) void savePlace(placeAt(at))
      restingPage.current = at
      navigate(`/read/${book.id}/${at}`, { replace: true })
    }, 400)
  }
  const onScroll = () => {
    const el = scroller.current
    if (el && !paged) moveTo(pageAt(layout.tops, el.scrollTop, el.clientHeight))
  }
  useEffect(() => () => window.clearTimeout(saveTimer.current), [])

  const zoomIndex = ZOOMS.indexOf(zoom)

  const turn = (dir: 1 | -1) => {
    setBars(false)
    if (dir < 0 ? atStart : atEnd) return
    moveTo(dir < 0 ? spreadOf(shown[0] - 1, pages, two)[0] : shown.at(-1)! + 1)
    if (scroller.current) scroller.current.scrollTop = 0
  }
  const toggleBars = () => {
    if (fullPage) setBars((on) => !on)
  }
  const turning = usePageTurning({
    turn,
    onMiddle: toggleBars,
    sides: settings.tapToTurn,
    width: box.w,
    still: zoom <= 1,
  })

  /** Keeps the bars up, so that it can be switched straight back. */
  const toggleMode = (e: MouseEvent<HTMLButtonElement>) => {
    // The bars stay while something in them has the focus, which a click needn't leave there.
    if (e.detail) e.currentTarget.blur()
    void updateSettings({ pdfMode: paged ? 'scroll' : 'paged' })
    setZoom(1)
    setBars(true)
  }
  // Switched: the same page, from its top.
  const wasPaged = useRef(paged)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || !placed.current || wasPaged.current === paged) return
    wasPaged.current = paged
    el.scrollTop = paged ? 0 : layout.tops[currentRef.current] - GAP
  }, [paged, layout.tops])

  /** The reader view, and back, at the same page. */
  const toggleFocus = () => {
    setBars(false)
    // As when switching between pages and scrolling.
    if (settings.pdfMode === 'paged') setZoom(1)
    focus.toggle(book.id)
  }
  useFullScreen(focused, () => {
    setPanel(false)
    toggleFocus()
  })

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (panel || e.ctrlKey || e.altKey || e.metaKey) return
    if (isTyping(e.target)) return
    const on = e.target instanceof Element ? e.target : null
    if ((e.key === 'Escape' && focused) || (e.key === 'f' && !poem)) {
      toggleFocus()
      return e.preventDefault()
    }
    if (!paged) return
    // Up, down and space move about in a page that's larger than the window.
    const still = zoom <= 1
    if (['ArrowRight', 'PageDown'].includes(e.key) || (still && e.key === 'ArrowDown')) turn(1)
    else if (['ArrowLeft', 'PageUp'].includes(e.key) || (still && e.key === 'ArrowUp')) turn(-1)
    else if (still && e.key === ' ' && !on?.closest('button, a')) turn(e.shiftKey ? -1 : 1)
    else return
    e.preventDefault()
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  // ---- The text on the pages: selecting it, and reading it aloud ---------------------------
  const layers = useRef<Layers>(new Map())
  const text = usePdfText({
    book,
    doc,
    layers,
    place: () => {
      if (paged) return { page: currentRef.current, down: 0 }
      const y = scroller.current?.scrollTop ?? 0
      const at = Math.max(
        0,
        layout.tops.findLastIndex((top) => top <= y),
      )
      return { page: at, down: Math.max(0, y - layout.tops[at]) / layout.heights[at] }
    },
    reveal: (at, top, bottom) => {
      const el = scroller.current
      if (!el) return
      if (paged) {
        if (!spreadOf(currentRef.current, pages, two).includes(at)) moveTo(at)
        if (zoom <= 1) return
        const whole = spreadOf(at, pages, two)
        const { top: from, height } = spread(whole).places[whole.indexOf(at)]
        if (
          from + top * height < el.scrollTop ||
          from + bottom * height > el.scrollTop + el.clientHeight
        )
          // Once the page it's on is drawn.
          requestAnimationFrame(() => {
            el.scrollTop = from + top * height - el.clientHeight / 4
          })
        return
      }
      const y = layout.tops[at] + top * layout.heights[at]
      const end = layout.tops[at] + bottom * layout.heights[at]
      // Clear of the controls at the foot.
      if (y >= el.scrollTop && end <= el.scrollTop + el.clientHeight - 96) return
      el.scrollTo({
        top: Math.max(0, y - el.clientHeight / 4),
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    },
  })

  // ---- Text view: lay the text out again as chapters (once), then open it at this page ----
  const queryClient = useQueryClient()
  const [building, setBuilding] = useState<{ done: number; total: number } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const cancelBuild = useRef<AbortController | null>(null)
  useEffect(() => () => cancelBuild.current?.abort(), [])

  usePlaceFromElsewhere(book.id, saved, (place) => {
    // Moving, being read aloud or on its way to the text view: here is where it's being read.
    if (currentRef.current !== restingPage.current || text.speaking || building) return
    const at = Math.min(place.chapterIndex, pages - 1)
    restingPage.current = at
    navigate(`/read/${book.id}/${at}`, { replace: true })
  })

  const toTextView = async () => {
    const at = currentRef.current
    const controller = new AbortController()
    cancelBuild.current = controller
    setNotice(null)
    setBuilding({ done: 0, total: pages })
    try {
      const manifest = await ensureReflow(
        book.id,
        (done, total) => setBuilding({ done, total }),
        controller.signal,
      )
      const reflow = manifest.reflow!
      const [chapterIndex, block] = reflow.pages[at] ?? [0, 0]
      window.clearTimeout(saveTimer.current)
      await setPdfView(book.id, 'reflow')
      const words = reflow.chapters.slice(0, chapterIndex).reduce((n, c) => n + c.words, 0)
      const position = {
        bookId: book.id,
        chapterIndex,
        block,
        offset: 0,
        percent: reflow.totalWords ? words / reflow.totalWords : 0,
        updatedAt: Date.now(),
      }
      await savePlace(position)
      queryClient.setQueryData<BookManifest>(['manifest', book.id], {
        ...manifest,
        pdfView: 'reflow',
      })
      navigate(`/read/${book.id}/${chapterIndex}`, {
        replace: true,
        state: { restore: position },
      })
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setNotice(
          e instanceof NoTextError
            ? e.message
            : `Couldn't lay out the text: ${(e as Error).message}`,
        )
      setBuilding(null)
    }
  }

  return (
    <div
      className={`flex flex-col bg-surface-2 text-fg ${
        focused
          ? // Over the strip that moves the window; the pages start below it when they have no bar.
            `fixed bottom-0 left-0 z-20 ${fullPage ? 'top-(--window-bar)' : 'top-0'}`
          : // What the app's header, and the menu at the foot of a phone, leave of the window.
            'relative h-[calc(100dvh-6.75rem-var(--music,0px))] min-h-96 max-sm:h-[calc(100dvh-10.75rem-var(--music,0px))]'
      }`}
      style={
        focused
          ? ({ right: notesWidth, '--beside': `${notesWidth}px` } as CSSProperties)
          : undefined
      }
    >
      <div
        className={
          fullPage
            ? `absolute inset-x-0 -top-(--window-bar) z-30 transition-transform duration-200 motion-reduce:transition-none ${bars || panel ? '' : '-translate-y-full focus-within:translate-y-0'}`
            : 'shrink-0'
        }
      >
        {/* On a phone the buttons have a row of their own. */}
        <header
          className={`flex min-h-14 shrink-0 items-center gap-1 border-b border-border bg-bg px-2 max-sm:flex-wrap max-sm:py-1 ${focused ? 'window-drag pr-[max(0.5rem,calc(var(--window-right)-var(--beside,0px)))] pl-[max(0.5rem,var(--window-left))]' : ''}`}
        >
          <Link
            to={bookHome(book.id)}
            className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
            aria-label="Back"
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          <div className="min-w-0 flex-1 px-1 max-sm:basis-1/2">
            <p className="truncate text-sm font-medium">{shortTitle(book.title)}</p>
            <PageBox
              current={current}
              pages={pages}
              onGo={(p) => navigate(`/read/${book.id}/${p}`, { replace: true })}
            />
          </div>
          {/* On the page the music is in the app's header. */}
          {focused && <MiniPlayer />}
          {!poem && <BookmarkButton here={doc ? placeAt(current) : null} />}
          <ReaderMusicButton
            className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface-2"
            icon="size-5"
          />
          <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-between">
            <button
              type="button"
              onClick={() => changeZoom(ZOOMS[zoomIndex - 1])}
              disabled={zoomIndex <= 0}
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-40"
              aria-label="Zoom out"
            >
              <Minus className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => changeZoom(1)}
              className="w-12 rounded-md py-1 text-xs tabular-nums hover:bg-surface-2 max-sm:hidden"
              aria-label={paged ? 'Fit to the window' : 'Fit to width'}
              title={paged ? 'Fit to the window' : 'Fit to width'}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => changeZoom(ZOOMS[zoomIndex + 1])}
              disabled={zoomIndex >= ZOOMS.length - 1}
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-40"
              aria-label="Zoom in"
            >
              <Plus className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => void updateSettings({ pdfTheme: switchPdfTheme(dark, appDark) })}
              className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
              aria-label={dark ? 'Light pages' : 'Dark pages'}
              title={dark ? 'Light pages' : 'Dark pages'}
            >
              {dark ? (
                <Sun className="size-5" aria-hidden />
              ) : (
                <Moon className="size-5" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={text.toggle}
              disabled={!doc}
              className={`grid size-10 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-40 ${text.speaking ? 'text-accent' : ''}`}
              aria-label="Read aloud"
              aria-pressed={text.speaking}
              title="Read aloud"
            >
              <Headphones className="size-5" aria-hidden />
            </button>
            {focused && (
              <button
                type="button"
                onClick={toggleMode}
                className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
                aria-label={paged ? 'Read by scrolling' : 'Read by the page'}
                title={paged ? 'Read by scrolling' : 'Read by the page'}
              >
                {paged ? (
                  <ScrollText className="size-5" aria-hidden />
                ) : (
                  <BookOpen className="size-5" aria-hidden />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => void toTextView()}
              disabled={building !== null}
              className="grid size-10 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-40"
              aria-label="Show as text"
              title={book.reflow ? 'Show as text' : 'Show as text (lays out the text once)'}
            >
              <AlignLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={notesPanel.toggle}
              className={`grid size-10 place-items-center rounded-full hover:bg-surface-2 ${notes.open ? 'text-accent' : ''}`}
              aria-label="Notes beside the page"
              aria-pressed={notes.open}
              title="Notes beside the page"
            >
              <NotebookPen className="size-5" aria-hidden />
            </button>
            {book.toc.length > 0 && (
              <button
                type="button"
                onClick={() => setPanel(true)}
                className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
                aria-label="Contents"
              >
                <List className="size-5" aria-hidden />
              </button>
            )}
            {focused ? (
              <>
                <NewTabButton className="grid size-10 place-items-center rounded-full hover:bg-surface-2" />
                <button
                  type="button"
                  onClick={toggleFocus}
                  className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface-2"
                  aria-label="Leave focus (Esc)"
                  title="Leave focus (Esc)"
                >
                  <Minimize2 className="size-5" aria-hidden />
                </button>
              </>
            ) : (
              !poem && (
                <button
                  type="button"
                  onClick={toggleFocus}
                  className="mx-1 flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm hover:bg-surface-2"
                  title="Just the text, without the rest of Urdr (f)"
                >
                  <Maximize2 className="size-4" aria-hidden /> Focus
                </button>
              )
            )}
          </div>
        </header>
        {focused && <TabStrip />}
      </div>

      <div className="relative min-h-0 flex-1">
        {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- tap zones; the keyboard turns pages with the arrows, space and PageUp/PageDown */}
        <div
          ref={scroller}
          onScroll={onScroll}
          className={`absolute inset-0 overflow-auto ${focused ? 'overscroll-contain' : ''} ${paged && zoom <= 1 ? 'touch-pinch-zoom' : ''}`}
          style={{ bottom: paged && text.speaking ? SPEECH : 0 }}
          {...(paged && doc ? turning : null)}
          role="document"
          aria-label={book.title}
        >
          {error ? (
            <ErrorNote error={error} />
          ) : !doc || !box.w ? (
            <Spinner label="Opening PDF…" />
          ) : paged ? (
            <div
              className="relative"
              style={{ width: spread(shown).width, height: spread(shown).height }}
            >
              {/* The ones before and after are drawn already, so that turning to them is instant. */}
              {[
                atStart ? [] : spreadOf(shown[0] - 1, pages, two),
                shown,
                atEnd ? [] : spreadOf(shown.at(-1)! + 1, pages, two),
              ].flatMap((at) => {
                if (!at.length) return []
                const { places } = spread(at)
                return at.map((i, n) => (
                  <PdfPage
                    key={i}
                    doc={doc}
                    index={i}
                    root={scroller}
                    dark={dark}
                    palette={settings.palette}
                    layers={layers}
                    onLayer={text.onLayer}
                    style={{ ...places[n], visibility: at === shown ? 'visible' : 'hidden' }}
                  />
                ))
              })}
            </div>
          ) : (
            <div
              className="relative mx-auto"
              style={{ height: layout.total, width: Math.max(...layout.widths) + 24 }}
            >
              {layout.tops.map((top, i) => (
                <PdfPage
                  key={i}
                  doc={doc}
                  index={i}
                  root={scroller}
                  dark={dark}
                  palette={settings.palette}
                  layers={layers}
                  onLayer={text.onLayer}
                  style={{
                    top,
                    height: layout.heights[i],
                    width: layout.widths[i],
                    left: `calc(50% - ${layout.widths[i] / 2}px)`,
                  }}
                />
              ))}
            </div>
          )}
        </div>
        {paged && doc && (
          <PageControls
            pageRef={scroller}
            width={box.w}
            sides={settings.tapToTurn}
            can={{ previous: !atStart, next: !atEnd, menu: fullPage }}
          />
        )}
      </div>

      <SelectionToolbar
        contentRef={scroller}
        book={book}
        select={text.select}
        onNote={(quote, source) => notesPanel.send(passageNote(quote, source))}
      />
      {text.preparing !== null && (
        <p
          className="fixed bottom-4 z-30 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-2 text-sm shadow-lg"
          style={{ left: `calc((100vw - ${notesWidth}px) / 2)` }}
          role="status"
        >
          Getting the text ready… {text.preparing}%
        </p>
      )}
      {text.speaking && text.preparing === null && (
        <SpeechPlayer
          speech={text.speech}
          onClose={text.toggle}
          style={{ bottom: 16, left: `calc((100vw - ${notesWidth}px) / 2)` }}
        />
      )}

      {building && (
        <div
          className="fixed inset-x-0 bottom-6 z-40 mx-auto w-[min(420px,calc(100vw-32px))] rounded-xl border border-border bg-bg p-4 shadow-xl"
          role="status"
        >
          <p className="text-sm font-medium">Laying out the text…</p>
          <p className="mt-1 text-xs text-muted">
            Page {building.done} of {building.total}. This happens once; the text view is kept.
          </p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full bg-accent transition-[width]"
              style={{ width: `${(building.done / Math.max(1, building.total)) * 100}%` }}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              cancelBuild.current?.abort()
              setBuilding(null)
            }}
            className="mt-3 text-xs text-muted underline"
          >
            Cancel
          </button>
        </div>
      )}
      {(notice ?? text.notice) && (
        <div
          className="fixed inset-x-0 bottom-6 z-40 mx-auto flex w-[min(460px,calc(100vw-32px))] items-start gap-3 rounded-xl border border-border bg-bg p-4 text-sm shadow-xl"
          role="alert"
        >
          <p className="flex-1">{notice ?? text.notice}</p>
          <button
            type="button"
            onClick={() => {
              setNotice(null)
              text.clearNotice()
            }}
            className="text-muted underline"
          >
            OK
          </button>
        </div>
      )}

      {notes.open && <NotesPanel book={book} place={`p. ${current + 1}`} />}

      {panel && (
        <Sheet side="left" title="Contents" onClose={() => setPanel(false)}>
          <TocList
            book={book}
            currentChapter={current}
            linkTo={(e) => `/read/${book.id}/${e.chapterIndex}`}
            onNavigate={() => setPanel(false)}
          />
        </Sheet>
      )}
    </div>
  )
}

/** "Page 12 of 300", where the number is a box you can type a page into. */
function PageBox({
  current,
  pages,
  onGo,
}: {
  current: number
  pages: number
  onGo: (page: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const go = () => {
    const n = Number(draft)
    if (Number.isInteger(n) && n >= 1 && n <= pages) onGo(n - 1)
    setDraft(null)
  }
  return (
    <p className="flex items-center gap-1 text-xs whitespace-nowrap text-muted">
      Page
      <input
        value={draft ?? String(current + 1)}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={go}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        inputMode="numeric"
        aria-label={`Page, of ${pages}`}
        className="w-10 rounded border border-border bg-bg px-1 text-center tabular-nums"
      />
      of {pages}
    </p>
  )
}

/** One page: a sized placeholder, drawn to a canvas only while near the screen. */
function PdfPage({
  doc,
  index,
  root,
  dark,
  palette,
  layers,
  onLayer,
  style,
}: {
  doc: PDFDocumentProxy
  index: number
  root: React.RefObject<HTMLDivElement | null>
  dark: boolean
  palette: Palette
  /** Where the page puts its text while it's near the screen. */
  layers: React.RefObject<Layers>
  onLayer: (page: number) => void
  style: React.CSSProperties & { width: number; height: number }
}) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const photos = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  /** The pictures of the last drawing. Null before the first, while the page shows its number. */
  const [drawn, setDrawn] = useState<Quad[] | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        // A selection stays whole while it's dragged on over the pages.
        const selection = getSelection()
        const selected = selection && !selection.isCollapsed && selection.containsNode(el, true)
        setNear(entry.isIntersecting || Boolean(selected))
      },
      { root: root.current, rootMargin: MARGIN },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [root])

  const { width } = style
  useEffect(() => {
    const c = canvas.current
    if (!near || !c) return
    let task: RenderTask | undefined
    let cancelled = false
    void doc.getPage(index + 1).then((page) => {
      if (cancelled) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const viewport = page.getViewport({
        scale: (width * dpr) / page.getViewport({ scale: 1 }).width,
      })
      c.width = Math.round(viewport.width)
      c.height = Math.round(viewport.height)
      task = page.render({ canvas: c, viewport, recordImages: true })
      task.promise.then(
        () => !cancelled && setDrawn(pictureQuads(page.imageCoordinates)),
        () => {
          // Cancelled by scrolling away or zooming; the next render replaces it.
        },
      )
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, index, near, width])

  // Each drawing gives a new list, so this runs again after zooming or coming back to the page.
  useEffect(() => {
    if (dark && drawn && canvas.current && photos.current)
      drawPhotos(canvas.current, photos.current, drawn)
  }, [dark, drawn])

  const textBox = useRef<HTMLDivElement>(null)
  /** The page's own width, which the text layer's sizes are in. */
  const [ownWidth, setOwnWidth] = useState(0)
  const drew = useRef(onLayer)
  useEffect(() => {
    drew.current = onLayer
  })
  useEffect(() => {
    const el = textBox.current
    const all = layers.current
    if (!near || !el) return
    let cancelled = false
    let undo: (() => void) | undefined
    let layer: TextLayer | undefined
    void Promise.all([loadPdfjs(), doc.getPage(index + 1)])
      // The same text as extractPages gathers, so its runs and these elements match.
      .then(async ([lib, page]) => ({ lib, page, content: await page.getTextContent() }))
      .then(async ({ lib, page, content }) => {
        if (cancelled) return
        const viewport = page.getViewport({ scale: 1 })
        setOwnWidth(viewport.width)
        layer = new lib.TextLayer({ textContentSource: content, container: el, viewport })
        await layer.render()
        if (cancelled) return
        undo = steadySelection(el)
        all.set(index, layer.textDivs)
        drew.current(index)
      })
      .catch(() => {
        // The page can still be read, only not selected.
      })
    return () => {
      cancelled = true
      layer?.cancel()
      undo?.()
      all.delete(index)
      el.replaceChildren()
    }
  }, [doc, index, near, layers])

  return (
    <div
      ref={box}
      className={`absolute shadow-md ring-1 ${dark ? 'bg-[#1a1a1a] ring-white/10' : 'bg-white ring-black/10'}`}
      style={style}
      aria-label={`Page ${index + 1}`}
    >
      {!drawn && (
        <span className="absolute inset-0 grid place-items-center text-sm text-neutral-400">
          {index + 1}
        </span>
      )}
      {/* Inverted by 90%, for the dark grey above and soft white text; the hues turn back. */}
      {near && (
        <canvas
          ref={canvas}
          className={`relative block size-full ${dark ? '[filter:invert(0.9)_hue-rotate(180deg)]' : ''}`}
        />
      )}
      {near && dark && <canvas ref={photos} className="absolute inset-0 size-full" aria-hidden />}
      {/* The accent that marks the text goes with the page, which may not be as the app is. */}
      <div
        ref={textBox}
        className="pdf-text"
        data-theme={dark ? 'dark' : 'light'}
        data-palette={palette}
        style={{ '--total-scale-factor': ownWidth ? width / ownWidth : 1 } as React.CSSProperties}
      />
    </div>
  )
}
