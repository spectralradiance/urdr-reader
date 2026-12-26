import { useQueryClient } from '@tanstack/react-query'
import { AlignLeft, ArrowLeft, List, Minus, NotebookPen, Plus } from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { originalFile } from '../../books/local.ts'
import { openPdf } from '../../books/pdf.ts'
import { ensureReflow, NoTextError, setPdfView } from '../../books/pdfReflow.ts'
import type { BookManifest, PdfInfo } from '../../books/types.ts'
import { db } from '../../db/db.ts'
import { shortTitle } from '../../lib/format.ts'
import { ErrorNote, Spinner } from '../../ui/AppShell.tsx'
import { MiniPlayer } from '../music/MiniPlayer.tsx'
import { NewTabButton, TabStrip } from '../../ui/TabStrip.tsx'
import { NotesPanel } from '../notes/NotesPanel.tsx'
import { notesPanel, useNotesPanel, useNotesWidth } from '../notes/panel.ts'
import { Sheet } from '../reader/Sheet.tsx'
import { GAP, pageAt, pageLayout } from './layout.ts'
import { TocList } from '../reader/TocList.tsx'

const MAX_FIT = 960
const ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3]
/** Pages this far outside the screen are drawn ahead, and dropped beyond it to free memory. */
const MARGIN = '1500px 0px'

/** A PDF shown page by page, as printed. `page` is 0-based, from the URL. */
export function PdfReader({ book, page }: { book: BookManifest & { pdf: PdfInfo }; page: number }) {
  const navigate = useNavigate()
  const notes = useNotesPanel()
  const notesWidth = useNotesWidth()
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
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || !box.w || !doc) return
    if (placed.current && page === currentRef.current) return
    placed.current = true
    currentRef.current = page
    el.scrollTop = layout.tops[Math.min(page, pages - 1)] - GAP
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
      void db.positions.put({
        bookId: book.id,
        chapterIndex: at,
        block: 0,
        offset: 0,
        percent: pages > 1 ? at / (pages - 1) : 1,
        updatedAt: Date.now(),
      })
      navigate(`/read/${book.id}/${at}`, { replace: true })
    }, 400)
  }
  useEffect(() => () => window.clearTimeout(saveTimer.current), [])

  const zoomIndex = ZOOMS.indexOf(zoom)

  // ---- Text view: lay the text out again as chapters (once), then open it at this page ----
  const queryClient = useQueryClient()
  const [building, setBuilding] = useState<{ done: number; total: number } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const cancelBuild = useRef<AbortController | null>(null)
  useEffect(() => () => cancelBuild.current?.abort(), [])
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
      await db.positions.put(position)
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
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border bg-bg px-2">
        <Link
          to={`/book/${book.id}`}
          className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
          aria-label="Back to book"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-sm font-medium">{shortTitle(book.title)}</p>
          <PageBox
            current={current}
            pages={pages}
            onGo={(p) => navigate(`/read/${book.id}/${p}`, { replace: true })}
          />
        </div>
        <MiniPlayer small />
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
          className="w-12 rounded-md py-1 text-xs tabular-nums hover:bg-surface-2"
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
      {notice && (
        <div
          className="fixed inset-x-0 bottom-6 z-40 mx-auto flex w-[min(460px,calc(100vw-32px))] items-start gap-3 rounded-xl border border-border bg-bg p-4 text-sm shadow-xl"
          role="alert"
        >
          <p className="flex-1">{notice}</p>
          <button type="button" onClick={() => setNotice(null)} className="text-muted underline">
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
    <p className="flex items-center gap-1 text-xs text-muted">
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
  style,
}: {
  doc: PDFDocumentProxy
  index: number
  root: React.RefObject<HTMLDivElement | null>
  style: React.CSSProperties & { width: number; height: number }
}) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  /** The width last drawn at, so a page waiting for its first drawing says so. */
  const [drawnAt, setDrawnAt] = useState(0)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root: root.current,
      rootMargin: MARGIN,
    })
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
      task = page.render({ canvas: c, viewport })
      task.promise.then(
        () => setDrawnAt(width),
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

  return (
    <div
      ref={box}
      className="absolute bg-white shadow-md ring-1 ring-black/10"
      style={style}
      aria-label={`Page ${index + 1}`}
    >
      {!drawnAt && (
        <span className="absolute inset-0 grid place-items-center text-sm text-neutral-400">
          {index + 1}
        </span>
      )}
      {near && <canvas ref={canvas} className="relative block size-full" />}
    </div>
  )
}
