import { useQueryClient } from '@tanstack/react-query'
import {
  AlignLeft,
  ArrowLeft,
  Headphones,
  List,
  Minus,
  Moon,
  NotebookPen,
  Plus,
  Sun,
} from 'lucide-react'
import type { PDFDocumentProxy, RenderTask, TextLayer } from 'pdfjs-dist'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { originalFile } from '../../books/local.ts'
import { loadPdfjs, openPdf } from '../../books/pdf.ts'
import { ensureReflow, NoTextError, setPdfView } from '../../books/pdfReflow.ts'
import type { BookManifest, PdfInfo } from '../../books/types.ts'
import type { ReadingPosition } from '../../db/db.ts'
import { shortTitle } from '../../lib/format.ts'
import { ErrorNote, Spinner } from '../../ui/AppShell.tsx'
import { MiniPlayer } from '../music/MiniPlayer.tsx'
import { NewTabButton, TabStrip } from '../../ui/TabStrip.tsx'
import { NotesPanel } from '../notes/NotesPanel.tsx'
import { notesPanel, passageNote, useNotesPanel, useNotesWidth } from '../notes/panel.ts'
import { bookHome } from '../reader/bookHome.ts'
import { savePlace, usePlaceFromElsewhere } from '../reader/place.ts'
import { SelectionToolbar } from '../reader/SelectionToolbar.tsx'
import { switchPdfTheme, useAppDark, useSettings, type Palette } from '../reader/settings.ts'
import { Sheet } from '../reader/Sheet.tsx'
import { drawPhotos, pictureQuads, type Quad } from './dark.ts'
import { GAP, pageAt, pageLayout } from './layout.ts'
import { TocList } from '../reader/TocList.tsx'
import { SpeechPlayer } from '../tts/SpeechPlayer.tsx'
import { steadySelection, type Layers } from './selection.ts'
import './textLayer.css'
import { usePdfText } from './usePdfText.ts'

const MAX_FIT = 960
const ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3]
/** Pages this far outside the screen are drawn ahead, and dropped beyond it to free memory. */
const MARGIN = '1500px 0px'

/** A PDF shown page by page, as printed. `page` is 0-based, from the URL. */
export function PdfReader({
  book,
  page,
  saved,
}: {
  book: BookManifest & { pdf: PdfInfo }
  page: number
  saved: ReadingPosition | null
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
      const after = pageLayout(book.pdf.sizes, fitWidth, next)
      el.scrollTop = after.tops[at] + offset * after.heights[at]
    })
  }

  // Reading position: saved a moment after scrolling settles, and the URL kept in step.
  const saveTimer = useRef<number>(undefined)
  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    const p = pageAt(layout.tops, el.scrollTop, el.clientHeight)
    currentRef.current = p
    if (p !== current) setCurrent(p)
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      const at = currentRef.current
      if (at !== restingPage.current)
        void savePlace({
          bookId: book.id,
          chapterIndex: at,
          block: 0,
          offset: 0,
          percent: pages > 1 ? at / (pages - 1) : 1,
          updatedAt: Date.now(),
        })
      restingPage.current = at
      navigate(`/read/${book.id}/${at}`, { replace: true })
    }, 400)
  }
  useEffect(() => () => window.clearTimeout(saveTimer.current), [])

  const zoomIndex = ZOOMS.indexOf(zoom)

  // ---- The text on the pages: selecting it, and reading it aloud ---------------------------
  const layers = useRef<Layers>(new Map())
  const text = usePdfText({
    book,
    doc,
    layers,
    place: () => {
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
      className="fixed top-0 bottom-0 left-0 flex flex-col bg-surface-2 text-fg"
      style={{ right: notesWidth }}
    >
      {/* On a phone the buttons have a row of their own. */}
      <header className="flex min-h-14 shrink-0 items-center gap-1 border-b border-border bg-bg px-2 max-sm:flex-wrap max-sm:py-1">
        <Link
          to={bookHome(book.id)}
          className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
          aria-label="Back"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1 px-1 max-sm:basis-2/3">
          <p className="truncate text-sm font-medium">{shortTitle(book.title)}</p>
          <PageBox
            current={current}
            pages={pages}
            onGo={(p) => navigate(`/read/${book.id}/${p}`, { replace: true })}
          />
        </div>
        <MiniPlayer />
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
            aria-label="Fit to width"
            title="Fit to width"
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
          <NewTabButton className="grid size-10 place-items-center rounded-full hover:bg-surface-2" />
        </div>
      </header>
      <TabStrip />

      <div
        ref={scroller}
        onScroll={onScroll}
        className="relative flex-1 overflow-auto overscroll-contain"
        role="document"
        aria-label={book.title}
      >
        {error ? (
          <ErrorNote error={error} />
        ) : !doc || !box.w ? (
          <Spinner label="Opening PDF…" />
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
