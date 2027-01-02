import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  Headphones,
  List,
  Maximize2,
  Minimize2,
  NotebookPen,
  ScrollText,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useParams } from 'react-router'
import { useBookImages, useChapterHtml, useManifest } from '../../books/hosted.ts'
import { isSavedCopy } from '../../books/saved.ts'
import type { BookManifest } from '../../books/types.ts'
import { useCopyNamed, useReadingOf } from '../../fylgja/features/topics/useCopyNamed.ts'
import { db, type Quote, type ReadingPosition } from '../../db/db.ts'
import { displayHeading, knownLanguage, readingTime, shortTitle } from '../../lib/format.ts'
import { ErrorNote, Spinner } from '../../ui/AppShell.tsx'
import { listener, useListener } from '../listen/listener.ts'
import { ListenPill } from '../listen/ListenPlayer.tsx'
import { useRecordingOf } from '../listen/recorded.ts'
import { useFollowing } from '../listen/useFollowing.ts'
import { MiniPlayer } from '../music/MiniPlayer.tsx'
import { ReaderMusicButton } from '../music/ReaderMusic.tsx'
import { NewTabButton, TabStrip } from '../../ui/TabStrip.tsx'
import { useTabTitle } from '../../ui/tabs.ts'
import { useFullScreen } from '../../ui/fullScreen.ts'
import { scaled } from '../../ui/touch.ts'
import { useWindowBar } from '../../ui/windowBar.ts'
import { NotesPanel } from '../notes/NotesPanel.tsx'
import { notesPanel, passageNote, useNotesPanel, useNotesWidth } from '../notes/panel.ts'
import { offsetsToRange, rangeToOffsets } from '../quotes/quotes.ts'
import type { Segment } from '../tts/segments.ts'
import { SpeechPlayer } from '../tts/SpeechPlayer.tsx'
import { useSpeech } from '../tts/useSpeech.ts'
import { BookmarkButton } from './BookmarkButton.tsx'
import { bookHome } from './bookHome.ts'
import { prepareChapter } from './content.ts'
import { focus, isPoem, shellTop, useFocused } from './focus.ts'
import { PageControls } from './PageControls.tsx'
import {
  FINISHED,
  isAtRest,
  openBook,
  savePlace,
  usePlaceFromElsewhere,
  type Rest,
} from './place.ts'
import {
  countPages,
  pageOfAnchor,
  pageOfElement,
  readPagedAnchor,
  readScrollAnchor,
  scrollToAnchor,
  scrollToElement,
  type Anchor,
} from './position.ts'
import { FONTS, useSettings, type ReaderSettings } from './settings.ts'
import { SelectionToolbar, type Selected } from './SelectionToolbar.tsx'
import { opensWithTitle } from './titles.ts'
import { SettingsPanel } from './SettingsPanel.tsx'
import { reflowManifest, setPdfView } from '../../books/pdfReflow.ts'
import { PdfReader } from '../pdf/PdfReader.tsx'
import { Sheet } from './Sheet.tsx'
import { TocList } from './TocList.tsx'
import { usePageTurning } from './usePageTurning.ts'
import { useQuoteHighlights } from './useQuoteHighlights.ts'

/** The reader view's bar at the top. */
const headerHeight = () => scaled(56)
const footerHeight = () => scaled(56)
const GAP = 48
/** Around a page: at its sides, and above and below. */
const MARGINS = { narrow: [16, 16], medium: [32, 28], wide: [64, 48] } as const
/** The line at the foot of a page that fills the screen. */
const footLine = () => scaled(32)
/** The read-aloud controls, which a page keeps clear of. */
const speechHeight = () => scaled(60)

type NavState = { at?: 'end'; restore?: ReadingPosition } | null

/** /read/:id with no chapter → resume at the bookmark, or else the page last looked at. */
export function ReaderPage() {
  const { id, chapter } = useParams()
  const navigate = useNavigate()
  const manifest = useManifest(id)
  const book = useCopyNamed(manifest.data)
  const poem = isPoem(useReadingOf(id)?.kind)
  useTabTitle(book && shortTitle(book.title))
  // Saved position as of opening the book (null = never read). Loaded once, not live.
  const [saved, setSaved] = useState<{ id: string; position: ReadingPosition | null } | null>(null)

  // The next text opens on the page again.
  useEffect(() => () => focus.leave(), [id])

  // After the manifest: opening a book can redo its chapters and move the place to match.
  const opened = manifest.data?.id === id
  const load = useEffectEvent(async (bookId: string) => {
    const resuming = chapter === undefined
    const [place, bookmark] = await Promise.all([
      db.positions.get(bookId),
      db.bookmarks.get(bookId),
    ])
    openBook(bookId, bookmark !== undefined)
    // From here on a reload stays at the page it's at, wherever the last look inside ended.
    if (resuming && bookmark) {
      const { byHand: _, ...at } = bookmark
      await db.positions.put({ ...at, updatedAt: Date.now() })
    }
    return (resuming ? (bookmark ?? place) : (place ?? bookmark)) ?? null
  })
  useEffect(() => {
    if (id && opened) void load(id).then((position) => setSaved({ id, position }))
  }, [id, opened])

  useEffect(() => {
    if (id && chapter === undefined && saved?.id === id)
      navigate(`/read/${id}/${saved.position?.chapterIndex ?? 0}`, { replace: true })
  }, [id, chapter, saved, navigate])

  if (manifest.error) return <ErrorNote error={manifest.error} />
  if (manifest.isLoading || (manifest.data && (chapter === undefined || saved?.id !== id)))
    return <Spinner label="Opening book…" />
  if (!book || !saved) return <ErrorNote error="Book not found" />
  const { pdf, reflow } = book
  if (pdf && reflow && book.pdfView === 'reflow') {
    const text = reflowManifest({ ...book, reflow })
    const index = Math.min(Math.max(0, Number(chapter) || 0), text.chapters.length - 1)
    return (
      <Reader
        key={`${book.id}-reflow`}
        book={text}
        index={index}
        saved={saved.position}
        poem={poem}
      />
    )
  }
  if (pdf) {
    const page = Math.min(Math.max(0, Number(chapter) || 0), pdf.pages - 1)
    return (
      <PdfReader
        key={book.id}
        book={{ ...book, pdf }}
        page={page}
        saved={saved.position}
        poem={poem}
      />
    )
  }
  const index = Math.min(Math.max(0, Number(chapter) || 0), book.chapters.length - 1)
  return <Reader book={book} index={index} saved={saved.position} poem={poem} />
}

/**
 * A book's chapter or another text: on a page of the app, or in the reader view, which has the
 * window to itself and can turn pages.
 */
function Reader({
  book,
  index,
  saved,
  poem,
}: {
  book: BookManifest
  index: number
  saved: ReadingPosition | null
  /** Just the poem on a page, which is the only way it's shown. */
  poem: boolean
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const arrival = useNavigationType()
  const [settings, updateSettings] = useSettings()
  const chapter = book.chapters[index]
  const raw = useChapterHtml(book.id, chapter.file)
  const images = useBookImages(book.id)
  const imageUrls = images.data
  const html = useMemo(
    () =>
      raw.data && imageUrls !== undefined
        ? prepareChapter(book.id, raw.data, { book: book.title, chapter: chapter.title }, imageUrls)
        : '',
    [book.id, book.title, chapter.title, raw.data, imageUrls],
  )

  /** A Markdown text's title is taken out of it, as its name. */
  const untitled = useMemo(() => {
    if (!html || book.chapters.length > 1) return false
    const text = document.implementation.createHTMLDocument('').body
    text.innerHTML = html
    return !opensWithTitle(text, book.title)
  }, [html, book.chapters.length, book.title])

  const contentRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<Anchor>({ block: 0, offset: 0 })
  const laidOutHtml = useRef('')
  /** The step of the history the text was last placed for. */
  const arrivedBy = useRef('')
  /** Where the last layout put the text, until the reader moves from there. */
  const rest = useRef<Rest | null>(null)
  const saveTimer = useRef<number>(undefined)

  /** Whether the bars are shown; until it's said, scrolling has them and a full page doesn't. */
  const [bars, setBars] = useState<boolean | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const [panel, setPanel] = useState<'toc' | 'settings' | null>(null)
  const [page, setPage] = useState(0)
  const [pages, setPages] = useState(1)
  const [chapterFraction, setChapterFraction] = useState(0)
  /** What's on the page, for the bookmark. */
  const [here, setHere] = useState<ReadingPosition | null>(null)
  const [back, setBack] = useState<{ chapter: number; anchor: Anchor } | null>(null)
  const [screen, setScreen] = useState({ w: window.innerWidth, h: window.innerHeight })
  const notes = useNotesPanel()
  const notesWidth = useNotesWidth()
  /** What the page has once the notes have taken their side. */
  const viewport = { w: screen.w - notesWidth, h: screen.h }
  const place = displayHeading(chapter.title) || `Part ${index + 1}`

  const focused = useFocused() === book.id
  const paged = focused && settings.mode === 'paged'
  useQuoteHighlights(contentRef, book.id, index, html, paged)
  const fullPage = paged && settings.fullPage
  const hasFoot = fullPage && settings.foot !== 'none'
  /** Where the read-aloud controls sit. */
  const speechBottom = !focused
    ? // Clear of the menu at the foot of a phone.
      screen.w < 640
      ? 72
      : 16
    : !fullPage || bars
      ? footerHeight() + 12
      : (hasFoot ? footLine() : 0) + 8
  const pageBar = useRef<HTMLDivElement>(null)
  /** What covers the top of a text that scrolls. */
  const topInset = useCallback(
    () =>
      focused ? headerHeight() : shellTop() + (poem ? 0 : (pageBar.current?.offsetHeight ?? 0)),
    [focused, poem],
  )
  /** The start of a text on the page is the top of the page, not the text's first line. */
  const scrollTo = useCallback(
    (content: HTMLElement, anchor: Anchor) => {
      if (!focused && anchor.block === 0 && anchor.offset === 0)
        window.scrollTo({ top: 0, behavior: 'instant' })
      else scrollToAnchor(content, anchor, topInset())
    },
    [focused, topInset],
  )
  /** Set when this text has a recording, which is then listened to instead of a voice. */
  const recorded = useRecordingOf(book)
  const listening = useListener().recording?.id === book.id
  const windowBar = useWindowBar()
  /** A page that fills the window starts below the strip that moves it. */
  const pageTop = fullPage ? windowBar : 0
  const layout = pagedLayout(settings, viewport.w, viewport.h - pageTop, speaking || listening)

  // Keep the book on the shelf once opened. A saved copy stays with its topic.
  useEffect(() => {
    if (isSavedCopy(book.id)) return
    db.shelf.get(book.id).then((s) => {
      if (!s)
        db.shelf.put({
          bookId: book.id,
          title: book.title,
          authors: book.authors,
          cover: book.cover,
          addedAt: Date.now(),
        })
    })
  }, [book])

  useEffect(() => {
    const onResize = () => setScreen({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // ---- Saving position ---------------------------------------------------------------------

  const pendingSave = useRef<ReadingPosition | null>(null)
  const flushSave = useCallback(() => {
    window.clearTimeout(saveTimer.current)
    if (pendingSave.current) void savePlace(pendingSave.current)
    pendingSave.current = null
  }, [])

  const wordsBefore = useMemo(
    () => book.chapters.slice(0, index).reduce((n, c) => n + c.words, 0),
    [book, index],
  )

  /** Notes what is on the page, and saves it as the place unless the text was only laid out. */
  const capture = useCallback(
    (currentPage = page, totalPages = pages, at?: Anchor, laidOut = false) => {
      const content = contentRef.current
      if (!content || !content.firstElementChild) return
      let fraction: number
      if (paged) {
        // Laying the page out anew doesn't move the reader, however the lines fall.
        anchorRef.current = at ?? readPagedAnchor(content, currentPage, layout.step, layout.width)
        fraction = totalPages > 1 ? currentPage / (totalPages - 1) : 1
      } else {
        anchorRef.current = readScrollAnchor(content, topInset())
        // On the page the text ends before the page does.
        const end = focused
          ? document.documentElement.scrollHeight
          : window.scrollY + content.getBoundingClientRect().bottom
        const max = end - window.innerHeight
        fraction = max > 0 ? Math.min(1, window.scrollY / max) : 1
      }
      setChapterFraction(fraction)
      const percent = book.totalWords
        ? (wordsBefore + fraction * chapter.words) / book.totalWords
        : 0
      const shown: ReadingPosition = {
        bookId: book.id,
        chapterIndex: index,
        block: anchorRef.current.block,
        offset: anchorRef.current.offset,
        percent,
        updatedAt: Date.now(),
      }
      setHere(shown)
      const now = { ...anchorRef.current, atEnd: fraction > 0.999 }
      if (laidOut) rest.current = now
      // Laying the text out also scrolls it, which is no move either. A text that fits on one page
      // has been read by opening it, though.
      const readAtOnce = laidOut && !saved && percent >= FINISHED
      if (!readAtOnce && (laidOut || (!paged && isAtRest(rest.current, now)))) return
      rest.current = null
      pendingSave.current = shown
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(flushSave, 400)
    },
    [
      book,
      index,
      chapter.words,
      wordsBefore,
      focused,
      topInset,
      paged,
      page,
      pages,
      layout.step,
      layout.width,
      flushSave,
      saved,
    ],
  )

  // Don't lose the last position when the tab is hidden, closed or the reader unmounts.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flushSave()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flushSave)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flushSave)
      flushSave()
    }
  }, [flushSave])

  // ---- Layout + restoring position --------------------------------------------------------

  useLayoutEffect(() => {
    const content = contentRef.current
    if (!content || !html) return

    // New chapter, or a link to another place in this one: where should we land? Same chapter
    // re-layout: stay on the current anchor.
    const isNewChapter = laidOutHtml.current !== html || arrivedBy.current !== location.key
    arrivedBy.current = location.key
    const isFirstLayout = laidOutHtml.current === ''
    laidOutHtml.current = html
    const sentWith = location.state as NavState
    // A reload brings back how this chapter was first reached; where it was left since counts more.
    const outdated =
      isFirstLayout &&
      saved !== null &&
      (sentWith?.at !== undefined ||
        (!!sentWith?.restore?.updatedAt && sentWith.restore.updatedAt < saved.updatedAt))
    const state = outdated ? null : sentWith
    const hashTarget =
      isNewChapter && location.hash
        ? content.querySelector(`[id="${CSS.escape(location.hash.slice(1))}"]`)
        : null
    // On opening the book (incl. a reload), resume the saved spot if it's in this chapter.
    const restore = state?.restore ?? (isFirstLayout && !state ? saved : null)
    let target: Anchor | Element | 'end' = anchorRef.current
    if (isNewChapter) {
      if (hashTarget) target = hashTarget
      else if (state?.at === 'end') target = 'end'
      else if (restore?.chapterIndex === index)
        target = { block: restore.block, offset: restore.offset }
      else target = { block: 0, offset: 0 }
    }

    // Opening a book, or going where it was read further elsewhere, doesn't make this its latest
    // place: only going on from here does. Another device's may still be on its way.
    const laidOut = !isNewChapter || isFirstLayout || !!state?.restore?.updatedAt
    if (isFirstLayout && saved && saved.chapterIndex !== index)
      setBack({ chapter: saved.chapterIndex, anchor: saved })

    if (paged) {
      const total = countPages(content, layout.columnStep, layout.columns)
      const p =
        target === 'end'
          ? total - 1
          : target instanceof Element
            ? pageOfElement(content, target, layout.step)
            : pageOfAnchor(content, target, layout.step)
      const clamped = Math.min(Math.max(0, p), total - 1)
      setPages(total)
      setPage(clamped)
      const at = target === 'end' || target instanceof Element ? undefined : target
      capture(clamped, total, at, laidOut)
    } else {
      // Back and Forward have scrolled to where that chapter was left.
      const returned = isNewChapter && !isFirstLayout && arrival === 'POP'
      if (returned) anchorRef.current = readScrollAnchor(content, topInset())
      else if (target === 'end')
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
      else if (target instanceof Element) scrollToElement(target, topInset() + 16)
      else scrollTo(content, target)
      capture(undefined, undefined, undefined, laidOut)
    }
    // capture and the rest intentionally excluded: this runs on arriving and on layout changes only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    html,
    location.key,
    focused,
    paged,
    layout.width,
    layout.height,
    layout.columns,
    settings.size,
    settings.leading,
    settings.font,
    settings.justify,
  ])

  // Fonts and pictures that come later move the text: stay at the same words.
  const settle = useRef(() => {})
  useEffect(() => {
    settle.current = () => {
      const content = contentRef.current
      if (!paged || !content?.firstElementChild) return
      const total = countPages(content, layout.columnStep, layout.columns)
      const at = Math.min(pageOfAnchor(content, anchorRef.current, layout.step), total - 1)
      if (total === pages && at === page) return
      setPages(total)
      setPage(at)
      capture(at, total, anchorRef.current, true)
    }
  })
  useEffect(() => {
    const content = contentRef.current
    if (!paged || !content || !html) return
    let timer: number | undefined
    const soon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => settle.current(), 60)
    }
    document.fonts?.ready.then(soon)
    // Loading doesn't bubble, but it can be caught on the way down.
    content.addEventListener('load', soon, true)
    return () => {
      window.clearTimeout(timer)
      content.removeEventListener('load', soon, true)
    }
  }, [html, paged, settings.font])

  // ---- Scroll mode: track position, auto-hide chrome -----------------------------------------

  useEffect(() => {
    if (paged) return
    let lastY = window.scrollY
    let timer: number | undefined
    const onScroll = () => {
      if (timer !== undefined) return
      timer = window.setTimeout(() => {
        timer = undefined
        const y = window.scrollY
        if (y > lastY + 8 && y > 120) setBars(false)
        else if (y < lastY - 8) setBars(true)
        lastY = y
        capture()
      }, 100)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.clearTimeout(timer)
    }
  }, [paged, capture])

  // ---- Navigation --------------------------------------------------------------------------

  const goChapter = useCallback(
    (n: number, at?: 'end') => {
      if (n < 0 || n >= book.chapters.length) return
      navigate(`/read/${book.id}/${n}`, { state: (at ? { at } : null) satisfies NavState })
    },
    [book, navigate],
  )

  const turn = useCallback(
    (dir: 1 | -1) => {
      if (fullPage) setBars(false)
      if (!paged) return goChapter(index + dir, dir < 0 ? 'end' : undefined)
      const next = page + dir
      if (next < 0) return goChapter(index - 1, 'end')
      if (next >= pages) return goChapter(index + 1)
      setPage(next)
      capture(next, pages)
      const content = contentRef.current
      if (!content || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      if (settings.pageTurn === 'slide')
        content.animate(
          [page, next].map((p) => ({ transform: `translateX(${-p * layout.step}px)` })),
          { duration: 260, easing: 'ease-out' },
        )
      else if (settings.pageTurn === 'fade')
        content.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' })
    },
    [fullPage, paged, page, pages, index, goChapter, capture, settings.pageTurn, layout.step],
  )

  const jumpTo = useCallback(
    (targetId: string) => {
      setBack({ chapter: index, anchor: anchorRef.current })
      const ch = book.anchors[targetId]
      const content = contentRef.current
      const el = content?.querySelector(`[id="${CSS.escape(targetId)}"]`)
      if ((ch === undefined || ch === index) && el && content) {
        if (paged) {
          const p = pageOfElement(content, el, layout.step)
          setPage(p)
          capture(p, pages)
        } else scrollToElement(el, topInset() + 16)
      } else if (ch !== undefined) navigate(`/read/${book.id}/${ch}#${targetId}`)
    },
    [book, index, paged, layout.step, pages, capture, navigate, topInset],
  )

  const goBack = () => {
    if (!back) return
    const restore: ReadingPosition = {
      bookId: book.id,
      chapterIndex: back.chapter,
      ...back.anchor,
      percent: 0,
      updatedAt: 0,
    }
    setBack(null)
    if (back.chapter === index) {
      anchorRef.current = back.anchor
      const content = contentRef.current
      if (!content) return
      if (paged) setPage(pageOfAnchor(content, back.anchor, layout.step))
      else scrollTo(content, back.anchor)
    } else navigate(`/read/${book.id}/${back.chapter}`, { state: { restore } satisfies NavState })
  }

  usePlaceFromElsewhere(book.id, saved, (there) => {
    // Moving or being read aloud: here is where it's being read.
    if (pendingSave.current || speaking || listening) return
    const from = anchorRef.current
    const content = contentRef.current
    const drawn = laidOutHtml.current !== '' && content?.firstElementChild
    if (drawn) {
      if (
        there.chapterIndex === index &&
        there.block === from.block &&
        there.offset === from.offset
      )
        return
      setBack({ chapter: index, anchor: from })
    }
    if (!drawn || there.chapterIndex !== index)
      return void navigate(`/read/${book.id}/${there.chapterIndex}`, {
        replace: true,
        state: { restore: there } satisfies NavState,
      })
    if (paged) {
      const p = pageOfAnchor(content, there, layout.step)
      setPage(p)
      capture(p, pages, { block: there.block, offset: there.offset }, true)
    } else {
      scrollTo(content, there)
      capture(undefined, undefined, undefined, true)
    }
  })

  const onContentClick = (e: MouseEvent) => {
    const link = (e.target as Element).closest('a')
    const href = link?.getAttribute('href')
    if (href?.startsWith('#')) {
      e.preventDefault()
      e.stopPropagation()
      jumpTo(href.slice(1))
    }
  }

  const { foundBars } = settings
  const toggleBars = useCallback(() => {
    setBars((shown) => !(shown ?? !fullPage))
    if (fullPage && !foundBars) updateSettings({ foundBars: true })
  }, [fullPage, foundBars, updateSettings])

  /** The reader view, and back, at the same place. */
  const toggleFocus = useCallback(() => {
    // Scrolling notes the place only a moment later.
    if (!paged) capture()
    setBars(null)
    focus.toggle(book.id)
  }, [book.id, paged, capture])
  useFullScreen(focused, () => {
    setPanel(null)
    toggleFocus()
  })

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input, select, textarea')) return
      if (e.key === 'Escape') {
        if (panel) setPanel(null)
        else if (focused) toggleFocus()
        else return
      } else if (e.key === 't') setPanel((p) => (p === 'toc' ? null : 'toc'))
      else if (e.key === 'n' && !e.ctrlKey && !e.altKey && !e.metaKey) notesPanel.toggle()
      else if (e.key === 'f' && !poem && !e.ctrlKey && !e.altKey && !e.metaKey) toggleFocus()
      else if (e.key === ']') goChapter(index + 1)
      else if (e.key === '[') goChapter(index - 1)
      else if (paged && ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key)) turn(1)
      else if (paged && ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) turn(-1)
      else if (paged && e.key === ' ') turn(e.shiftKey ? -1 : 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paged, focused, poem, panel, toggleFocus, turn, goChapter, index])

  // Keep the screen awake while reading.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    const request = () => {
      if (document.visibilityState === 'visible')
        navigator.wakeLock?.request('screen').then(
          (l) => (lock = l),
          () => {},
        )
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      document.removeEventListener('visibilitychange', request)
      lock?.release()
    }
  }, [])

  // Pages: tapping the sides, swiping and the mouse wheel
  const pageRef = useRef<HTMLDivElement>(null)
  const turning = usePageTurning({
    turn,
    onMiddle: () => {
      if (fullPage) toggleBars()
    },
    sides: settings.tapToTurn,
    width: viewport.w,
  })

  // ---- Read aloud --------------------------------------------------------------------------

  /** Keep the sentence being spoken on screen. */
  const follow = (seg: Segment) => {
    const content = contentRef.current
    if (!content) return
    const range = offsetsToRange(content, {
      start: { block: seg.block, offset: seg.start },
      end: { block: seg.block, offset: seg.end },
    })
    if (!range) return
    if (paged) {
      const p = pageOfElement(content, range, layout.step)
      if (p !== page) {
        setPage(p)
        capture(p, pages)
      }
      return
    }
    const r = range.getBoundingClientRect()
    if (r.top < topInset() + 8 || r.bottom > window.innerHeight - footerHeight() - 96)
      window.scrollTo({
        top: Math.max(0, window.scrollY + r.top - window.innerHeight / 3),
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      })
  }

  // Unknown is taken as the reader's own language: it decides which voices are offered.
  const lang = knownLanguage(book.language)
  const speech = useSpeech(contentRef, html, {
    lang,
    title: displayHeading(chapter.title),
    artist: shortTitle(book.title),
    onSegment: follow,
    onEnd: () => {
      if (index + 1 >= book.chapters.length) return
      speech.continueOnLoad(0)
      goChapter(index + 1)
    },
  })

  const following = useFollowing(contentRef, html, {
    ...recorded,
    lang,
    onSentence: follow,
    onLeave: (way) => goChapter(index + way),
  })

  const readFrom = (at: Quote['start']) => {
    if (recorded.recording) return following.playFrom(at)
    setSpeaking(true)
    speech.playFrom(at)
  }

  const select = (range: Range, text: string): Selected | null => {
    const offsets = contentRef.current && rangeToOffsets(contentRef.current, range)
    if (!offsets) return null
    return {
      text: () => text,
      source: chapter.title,
      place: () => ({ chapterIndex: index, chapterTitle: chapter.title, ...offsets }),
      readAloud: recorded.recording || speech.supported ? () => readFrom(offsets.start) : undefined,
      recorded: recorded.recording !== null,
    }
  }

  // A PDF's reflow view can switch back to its pages, at the page this text came from.
  const queryClient = useQueryClient()
  const toPageView = async () => {
    const block = contentRef.current?.children[anchorRef.current.block] as HTMLElement | undefined
    const pdfPage = Number(block?.dataset.page ?? 0) || 0
    pendingSave.current = null
    window.clearTimeout(saveTimer.current)
    speech.close()
    await setPdfView(book.id, 'page')
    const total = queryClient.getQueryData<BookManifest>(['manifest', book.id])?.pdf?.pages ?? 1
    await savePlace({
      bookId: book.id,
      chapterIndex: pdfPage,
      block: 0,
      offset: 0,
      percent: total > 1 ? pdfPage / (total - 1) : 1,
      updatedAt: Date.now(),
    })
    queryClient.setQueryData<BookManifest>(
      ['manifest', book.id],
      (m) => m && { ...m, pdfView: 'page' },
    )
    navigate(`/read/${book.id}/${pdfPage}`, { replace: true })
  }

  /** Keeps the bars up, so that it can be switched straight back. */
  const toggleMode = (e: MouseEvent<HTMLButtonElement>) => {
    // The bars stay while something in them has the focus, which a click needn't leave there.
    if (e.detail) e.currentTarget.blur()
    updateSettings({ mode: paged ? 'scroll' : 'paged' })
    setBars(true)
  }

  const toggleSpeech = () => {
    if (recorded.recording) {
      if (listening) listener.stop()
      else following.playFrom(anchorRef.current)
    } else if (speaking) {
      speech.close()
      setSpeaking(false)
    } else {
      setSpeaking(true)
      speech.play(anchorRef.current.block)
    }
  }

  // ---- Render ------------------------------------------------------------------------------

  const readerVars = {
    '--reader-font': FONTS[settings.font].stack,
    '--reader-size': `${settings.size}px`,
    '--reader-leading': settings.leading,
    '--reader-align': settings.justify ? 'justify' : 'start',
    '--reader-hyphens': settings.justify ? 'auto' : 'manual',
    '--reader-indent': settings.justify ? '1.5em' : '0',
  } as CSSProperties

  const minutesLeft = readingTime(chapter.words * (1 - chapterFraction))
  const bookPercent = Math.round(
    ((wordsBefore + chapterFraction * chapter.words) / Math.max(1, book.totalWords)) * 100,
  )
  const showChrome = (bars ?? !fullPage) || panel !== null || (paged && !fullPage)
  const atStart = index === 0 && (!paged || page === 0)
  const atEnd = index === book.chapters.length - 1 && (!paged || page >= pages - 1)
  const foot = {
    page: `${page + 1} of ${pages}`,
    time: `${minutesLeft} left in chapter`,
    percent: `${bookPercent}%`,
    none: '',
  }[settings.foot]

  /** In the bar of the page and of the reader view. */
  const tools = (
    <>
      {book.source.name === 'PDF' && (
        <button
          type="button"
          onClick={() => void toPageView()}
          className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
          aria-label="Show as pages"
          title="Show as pages"
        >
          <FileText className="size-5" aria-hidden />
        </button>
      )}
      <button
        type="button"
        onClick={toggleSpeech}
        className={`grid size-10 place-items-center rounded-full hover:bg-surface-2 ${speaking || listening ? 'text-accent' : ''}`}
        aria-label={
          recorded.recording
            ? listening
              ? 'Stop the recording'
              : 'Listen to the recording'
            : speaking
              ? 'Stop reading aloud'
              : 'Read aloud'
        }
        aria-pressed={speaking || listening}
        title={recorded.recording ? 'Listen to the recording' : 'Read aloud'}
      >
        <Headphones className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={notesPanel.toggle}
        className={`grid size-10 place-items-center rounded-full hover:bg-surface-2 ${notes.open ? 'text-accent' : ''}`}
        aria-label="Notes beside the page (n)"
        aria-pressed={notes.open}
        title="Notes beside the page (n)"
      >
        <NotebookPen className="size-5" aria-hidden />
      </button>
      {(focused || book.toc.length > 1) && (
        <button
          type="button"
          onClick={() => setPanel(panel === 'toc' ? null : 'toc')}
          className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
          aria-label="Table of contents (t)"
        >
          <List className="size-5" aria-hidden />
        </button>
      )}
    </>
  )
  const textButton = (
    <button
      type="button"
      onClick={() => setPanel(panel === 'settings' ? null : 'settings')}
      className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
      aria-label="Reading settings"
    >
      <Type className="size-5" aria-hidden />
    </button>
  )

  return (
    <div
      className="min-h-dvh bg-bg text-fg"
      // The page makes room for the notes itself.
      style={{ paddingRight: focused ? notesWidth : 0 }}
    >
      {!focused && (
        <div
          ref={pageBar}
          className={`bg-bg ${poem ? '' : 'sticky top-[calc(3.5rem+var(--music,0px))] z-10 border-b border-border'}`}
        >
          <div className="mx-auto flex h-12 max-w-6xl items-center px-2">
            <Link
              to={bookHome(book.id)}
              className="flex h-10 min-w-0 items-center gap-1 rounded-full px-2 text-sm text-muted hover:text-fg"
            >
              <ArrowLeft className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{poem ? 'Back' : shortTitle(book.title)}</span>
            </Link>
            <div className="ml-auto flex shrink-0 items-center">
              {!poem && <BookmarkButton here={here} />}
              {tools}
              {textButton}
              {!poem && (
                <button
                  type="button"
                  onClick={toggleFocus}
                  className="mx-1 flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm hover:bg-surface-2"
                  title="Just the text, without the rest of Urdr (f)"
                >
                  <Maximize2 className="size-4" aria-hidden /> Focus
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {/* The reader view's top bar */}
      {focused && (
        <header
          className={`fixed top-0 left-0 z-30 border-b border-border bg-bg/95 backdrop-blur transition-transform duration-200 motion-reduce:transition-none ${showChrome ? '' : '-translate-y-full focus-within:translate-y-0'}`}
          style={{ right: notesWidth, '--beside': `${notesWidth}px` } as CSSProperties}
        >
          <div className="window-drag flex h-14 items-center gap-2 pr-[max(0.5rem,calc(var(--window-right)-var(--beside,0px)))] pl-[max(0.5rem,var(--window-left))]">
            <Link
              to={bookHome(book.id)}
              className="grid size-10 place-items-center rounded-full hover:bg-surface-2"
              aria-label="Back"
            >
              <ArrowLeft className="size-5" aria-hidden />
            </Link>
            <div className="min-w-0 flex-1 text-center">
              {displayHeading(chapter.title).toLowerCase() !==
                shortTitle(book.title).toLowerCase() && (
                <p className="truncate text-xs text-muted">{shortTitle(book.title)}</p>
              )}
              <p className="truncate text-sm font-medium">{displayHeading(chapter.title)}</p>
            </div>
            <MiniPlayer />
            {/* On a phone it's among the settings, to leave room for the title. */}
            <ReaderMusicButton
              className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface-2 max-sm:hidden"
              icon="size-5"
            />
            {tools}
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
            {textButton}
            <NewTabButton className="grid size-10 place-items-center rounded-full hover:bg-surface-2 touch:max-lg:hidden" />
            <button
              type="button"
              onClick={toggleFocus}
              className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface-2"
              aria-label="Leave focus (Esc)"
              title="Leave focus (Esc)"
            >
              <Minimize2 className="size-5" aria-hidden />
            </button>
          </div>
          <TabStrip />
        </header>
      )}

      {raw.isLoading ? (
        <Spinner />
      ) : raw.error ? (
        <ErrorNote error={raw.error} />
      ) : paged ? (
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- tap zones; the keyboard turns pages with the arrows, space and PageUp/PageDown
        <div
          ref={pageRef}
          className="fixed bottom-0 left-0 touch-pinch-zoom select-text"
          style={{ top: pageTop, right: notesWidth }}
          {...turning}
        >
          <div
            className="reader-paged absolute"
            style={{
              top: layout.top,
              height: layout.height,
              left: (viewport.w - layout.width) / 2,
              width: layout.width,
            }}
          >
            {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- delegates clicks on in-book links, which are focusable and fire click on Enter */}
            <div
              ref={contentRef}
              lang={lang}
              className="reader-content"
              style={
                {
                  ...readerVars,
                  '--page-height': `${layout.height}px`,
                  width: layout.width,
                  columnCount: layout.columns,
                  columnGap: GAP,
                  transform: `translateX(${-page * layout.step}px)`,
                } as CSSProperties
              }
              onClick={onContentClick}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </div>
          {hasFoot && (
            <p
              className="absolute inset-x-0 bottom-0 mx-auto flex items-center justify-between gap-4 text-xs text-muted select-none"
              style={{ height: footLine(), width: layout.width }}
            >
              <span className="truncate">{displayHeading(chapter.title)}</span>
              <span className="shrink-0 tabular-nums">{foot}</span>
            </p>
          )}
          <PageControls
            pageRef={pageRef}
            width={viewport.w}
            sides={settings.tapToTurn}
            can={{ previous: !atStart, next: !atEnd, menu: fullPage }}
          />
        </div>
      ) : (
        <article
          className={`mx-auto px-5 ${focused ? 'pt-20 pb-36' : poem ? 'pt-4 pb-10' : 'pt-10 pb-10'}`}
          style={{ maxWidth: `calc(${settings.width} * ${settings.size}px + 40px)` }}
        >
          {!focused && untitled && (
            <h1
              className="mb-6 text-3xl leading-tight font-semibold"
              style={{ fontFamily: FONTS[settings.font].stack }}
            >
              {shortTitle(book.title)}
            </h1>
          )}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- delegates clicks on in-book links, which are focusable and fire click on Enter */}
          <div
            ref={contentRef}
            lang={lang}
            className="reader-content"
            style={readerVars}
            onClick={onContentClick}
            dangerouslySetInnerHTML={{ __html: html }}
          />
          {!poem && (
            <nav className="mt-16 flex items-center justify-between gap-4 border-t border-border pt-6 text-sm">
              {index > 0 ? (
                <button
                  type="button"
                  onClick={() => goChapter(index - 1)}
                  className="flex items-center gap-1 text-muted hover:text-fg"
                >
                  <ChevronLeft className="size-4" aria-hidden /> Previous
                </button>
              ) : (
                <span />
              )}
              {!focused && book.chapters.length > 1 && (
                <span className="text-xs text-muted tabular-nums">
                  {index + 1} of {book.chapters.length} · {bookPercent}%
                </span>
              )}
              {index < book.chapters.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goChapter(index + 1)}
                  className="flex items-center gap-1 rounded-full bg-accent px-5 py-2 font-medium text-accent-fg"
                >
                  {displayHeading(book.chapters[index + 1].title)}{' '}
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              ) : (
                <Link
                  to={bookHome(book.id)}
                  className="rounded-full bg-accent px-5 py-2 font-medium text-accent-fg"
                >
                  {isSavedCopy(book.id) ? 'Finished · back' : 'Finished · back to book'}
                </Link>
              )}
            </nav>
          )}
        </article>
      )}

      {/* And its bottom bar */}
      {focused && (
        <footer
          className={`fixed bottom-0 left-0 z-30 border-t border-border bg-bg/95 backdrop-blur transition-transform duration-200 motion-reduce:transition-none ${showChrome ? '' : 'translate-y-full focus-within:translate-y-0'}`}
          style={{ height: footerHeight(), right: notesWidth }}
        >
          <div className="mx-auto flex h-full max-w-3xl items-center gap-3 px-3 text-xs text-muted">
            <button
              type="button"
              onClick={() => turn(-1)}
              disabled={atStart}
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-30"
              aria-label={paged ? 'Previous page' : 'Previous chapter'}
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <div className="min-w-0 flex-1">
              <ChapterScrubber book={book} index={index} onCommit={goChapter} />
              <div className="mt-1 flex justify-between gap-2">
                <span className="truncate">
                  Ch. {index + 1} of {book.chapters.length}
                  {paged && ` · page ${page + 1} of ${pages}`}
                </span>
                <span className="shrink-0">
                  {minutesLeft} left in chapter · {bookPercent}%
                </span>
              </div>
            </div>
            <BookmarkButton here={here} />
            <button
              type="button"
              onClick={() => turn(1)}
              disabled={atEnd}
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-30"
              aria-label={paged ? 'Next page' : 'Next chapter'}
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>
        </footer>
      )}

      {speaking && (
        <SpeechPlayer
          speech={speech}
          onClose={toggleSpeech}
          style={{ bottom: speechBottom, left: viewport.w / 2, maxWidth: viewport.w - 16 }}
        />
      )}

      {/* On the page its controls are in the app's header. */}
      {listening && focused && (
        <ListenPill
          onHere={() => following.playFrom(anchorRef.current)}
          style={{ bottom: speechBottom, left: viewport.w / 2, maxWidth: viewport.w - 16 }}
        />
      )}

      {fullPage && !foundBars && !showChrome && !speaking && !listening && !back && html && (
        <button
          type="button"
          onClick={toggleBars}
          className="fixed bottom-12 z-20 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-2 text-sm shadow-lg"
          style={{ left: viewport.w / 2, maxWidth: viewport.w - 16 }}
        >
          {settings.tapToTurn
            ? 'Sides turn the page, the middle shows the menu'
            : 'Tap the page for the menu'}
        </button>
      )}

      {back && !speaking && !listening && (
        // Two sibling buttons: a control nested inside a <button> can't be reached by keyboard.
        <div
          className="fixed bottom-20 z-30 flex -translate-x-1/2 items-center rounded-full border border-border bg-surface text-sm shadow-lg"
          style={{ left: viewport.w / 2, maxWidth: viewport.w - 16 }}
        >
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-2 py-2 pr-1.5 pl-4"
          >
            <Undo2 className="size-4" aria-hidden /> Back to where you were
          </button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setBack(null)}
            className="py-2 pr-4 pl-1.5 text-muted"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      )}

      {!raw.isLoading && (
        <SelectionToolbar
          contentRef={contentRef}
          book={book}
          select={select}
          onNote={(text) => notesPanel.send(passageNote(text, place))}
        />
      )}

      {notes.open && <NotesPanel key={book.id} book={book} place={place} />}

      {panel === 'toc' && (
        <Sheet side="left" title="Contents" onClose={() => setPanel(null)}>
          <TocList
            book={book}
            currentChapter={index}
            linkTo={(e) => `/read/${book.id}/${e.chapterIndex}${e.anchor ? `#${e.anchor}` : ''}`}
            onNavigate={() => {
              setBack({ chapter: index, anchor: anchorRef.current })
              setPanel(null)
            }}
          />
        </Sheet>
      )}
      {panel === 'settings' && (
        <Sheet side="right" title="Reading settings" onClose={() => setPanel(null)}>
          {/* In the reader view it's in the bar at the top, where there's room. */}
          <div className={`p-2 ${focused ? 'sm:hidden' : ''}`}>
            <ReaderMusicButton
              className="flex w-full items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
              icon="size-5"
              label
            />
          </div>
          <SettingsPanel
            settings={settings}
            update={updateSettings}
            canSpread={viewport.w >= 1000}
            focused={focused}
            poem={poem}
          />
        </Sheet>
      )}
    </div>
  )
}

function pagedLayout(s: ReaderSettings, vw: number, vh: number, speaking: boolean) {
  const [side, edge] = MARGINS[s.margins]
  const available = vw - Math.min(side, vw * 0.1) * 2
  const column = s.width * s.size
  const columns = s.spread && vw >= 1000 && available >= column * 1.6 + GAP ? 2 : 1
  const width = Math.floor(Math.min(available, columns * column + (columns - 1) * GAP))
  const columnWidth = (width - (columns - 1) * GAP) / columns
  const foot = s.fullPage ? (s.foot === 'none' ? 0 : footLine()) : footerHeight()
  const top = (s.fullPage ? 0 : headerHeight()) + edge
  const bottom = Math.max(foot + 8, s.fullPage ? edge : 0) + (speaking ? speechHeight() + 12 : 0)
  return {
    top,
    width,
    height: Math.max(120, vh - top - bottom),
    columns,
    columnStep: columnWidth + GAP,
    step: width + GAP,
  }
}

function ChapterScrubber({
  book,
  index,
  onCommit,
}: {
  book: BookManifest
  index: number
  onCommit: (n: number) => void
}) {
  const [value, setValue] = useState<number | null>(null)
  const shown = value ?? index
  return (
    <div className="relative">
      {value !== null && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 max-w-[80vw] -translate-x-1/2 truncate rounded bg-fg px-2 py-1 text-xs text-bg">
          {displayHeading(book.chapters[shown].title)}
        </div>
      )}
      <input
        type="range"
        min={0}
        max={book.chapters.length - 1}
        value={shown}
        aria-label="Jump to chapter"
        onChange={(e) => setValue(Number(e.target.value))}
        onPointerUp={() => {
          if (value !== null && value !== index) onCommit(value)
          setValue(null)
        }}
        onKeyUp={(e) => {
          if (e.key === 'Enter' && value !== null) {
            onCommit(value)
            setValue(null)
          }
        }}
        className="block h-1 w-full cursor-pointer touch:h-6 accent-[var(--accent)]"
      />
    </div>
  )
}
