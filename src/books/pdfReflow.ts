// The reflow view of a PDF: its text laid out again as chapters for the normal reader, so it
// gets the reader's typography, read-aloud and quotes. Built once, on request, and stored
// next to the PDF. Page view stays available; positions convert through `pages`.

import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { db, type BookFile } from '../db/db.ts'
import { originalFile } from './local.ts'
import { isSavedCopy } from './saved.ts'
import { repairLigatures } from './ligatures.ts'
import { loadPdfjs, openPdf } from './pdf.ts'
import { analysePages, type Block, type PageText } from './pdfText.ts'
import type { BookManifest, ChapterInfo, ReflowInfo, TocEntry } from './types.ts'

export class NoTextError extends Error {}

const MAX_CHAPTER_WORDS = 12_000
const PART_WORDS = 6_000

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const wordCount = (s: string) => s.match(/\S+/g)?.length ?? 0

/** Read every page's positioned text. Progress is reported per page; abortable. */
export async function extractPages(
  doc: PDFDocumentProxy,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<PageText[]> {
  const { Util } = await loadPdfjs()
  const pages: PageText[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    const page = await doc.getPage(i)
    const viewport = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    const runs = content.items
      .filter((it): it is TextItem => 'str' in it)
      .map((it) => {
        const [, , c, d, x, y] = Util.transform(viewport.transform, it.transform) as number[]
        return { str: it.str, x, y, w: it.width, size: Math.hypot(c, d) }
      })
    pages.push({ width: viewport.width, height: viewport.height, runs })
    page.cleanup()
    onProgress?.(i, doc.numPages)
  }
  return pages
}

type Built = {
  /** `start` is the chapter's first block. */
  chapters: { title: string; html: string; words: number; start: number }[]
  toc: TocEntry[]
  anchors: Record<string, number>
  pages: [number, number][]
}

/**
 * Blocks → chapters. Split at the PDF's bookmarks when it has them (at the shallowest level
 * with enough entries), else at large headings, else by length; long chapters split again.
 */
export function buildReflow(blocks: Block[], outline: TocEntry[], pageCount: number): Built {
  // Where each page's text starts, as a block index.
  const pageStart: number[] = []
  let b = 0
  for (let p = 0; p < pageCount; p++) {
    while (b < blocks.length && blocks[b].page < p) b++
    pageStart.push(Math.min(b, Math.max(0, blocks.length - 1)))
  }

  type Split = { block: number; title: string }
  let splits: Split[] = []
  if (outline.length) {
    const levels = outline.map((e) => e.level)
    let level = Math.min(...levels)
    const count = (l: number) => outline.filter((e) => e.level <= l).length
    while (count(level) < 3 && levels.some((l) => l > level)) level++
    // Too few, too long chapters (an epic's three parts, say): use the next level down instead.
    const total = blocks.reduce((n, x) => n + wordCount(x.text), 0)
    while (
      total / count(level) > PART_WORDS &&
      levels.some((l) => l > level) &&
      count(level + 1) <= 400
    )
      level++
    for (const e of outline.filter((x) => x.level <= level)) {
      const block = pageStart[Math.min(e.chapterIndex, pageCount - 1)]
      if (block !== undefined && !splits.some((s) => s.block === block))
        splits.push({ block, title: e.title })
    }
  } else {
    const headings = blocks.flatMap((x, i) =>
      x.kind === 'h2' ? [{ block: i, title: x.text }] : [],
    )
    if (headings.length >= 3 && headings.length <= 400) splits = headings
  }
  splits.sort((x, y) => x.block - y.block)
  if (!splits.length || splits[0].block > 0)
    splits.unshift({ block: 0, title: splits.length ? 'Front matter' : '' })

  const words = blocks.map((x) => wordCount(x.text))
  const sum = (from: number, to: number) => words.slice(from, to).reduce((n, w) => n + w, 0)
  type Range = { title: string; start: number; end: number }
  let ranges: Range[] = splits.map((s, i) => ({
    title: s.title,
    start: s.block,
    end: splits[i + 1]?.block ?? blocks.length,
  }))
  // Near-empty chapters (a title page, a part's half-title, a heading split over two lines)
  // fold into what follows. A bookmark's own title wins; split headings join up.
  const fromOutline = outline.length > 0
  ranges = ranges.reduceRight<Range[]>((after, r) => {
    const next = after[0]
    if (!next || sum(r.start, r.end) >= 60) return [r, ...after]
    const title =
      fromOutline || r.title === 'Front matter' ? next.title : `${r.title} ${next.title}`
    return [{ title, start: r.start, end: next.end }, ...after.slice(1)]
  }, [])
  ranges = ranges.flatMap((r) => {
    if (sum(r.start, r.end) <= MAX_CHAPTER_WORDS) return [r]
    const parts: Range[] = []
    let start = r.start
    let n = 0
    for (let i = r.start; i < r.end; i++) {
      n += words[i]
      if (n >= PART_WORDS && i + 1 < r.end && sum(i + 1, r.end) > PART_WORDS / 3) {
        parts.push({ title: '', start, end: i + 1 })
        start = i + 1
        n = 0
      }
    }
    parts.push({ title: '', start, end: r.end })
    return parts.map((p, i) => ({
      ...p,
      title: r.title ? (i === 0 ? r.title : `${r.title} (${i + 1})`) : '',
    }))
  })
  const pageLabel = (r: Range) => {
    const first = blocks[r.start]?.page ?? 0
    const last = blocks[r.end - 1]?.page ?? first
    return first === last ? `Page ${first + 1}` : `Pages ${first + 1}–${last + 1}`
  }

  const chapterOf = (block: number) => ranges.findIndex((r) => block >= r.start && block < r.end)
  const anchors: Record<string, number> = {}
  const idAt = new Map<number, string>()
  pageStart.forEach((block, p) => {
    if (!idAt.has(block)) idAt.set(block, `page-${p + 1}`)
    anchors[`page-${p + 1}`] = Math.max(0, chapterOf(block))
  })

  const chapters = ranges.map((r) => {
    const html = blocks
      .slice(r.start, r.end)
      .map((x, i) => {
        const at = r.start + i
        const id = idAt.get(at)
        const attrs = `${id ? ` id="${id}"` : ''} data-page="${x.page}"`
        if (x.kind !== 'p') return `<${x.kind}${attrs}>${escape(x.text)}</${x.kind}>`
        if (x.verse)
          return `<p class="verse"${attrs}>${x.text.split('\n').map(escape).join('<br>')}</p>`
        return `<p${attrs}>${escape(x.text)}</p>`
      })
      .join('\n')
    return { title: r.title || pageLabel(r), html, words: sum(r.start, r.end), start: r.start }
  })

  const toc: TocEntry[] = outline.length
    ? outline.map((e) => {
        const page = Math.min(e.chapterIndex, pageCount - 1)
        return {
          title: e.title,
          level: e.level,
          chapterIndex: Math.max(0, chapterOf(pageStart[page])),
          anchor: `page-${page + 1}`,
        }
      })
    : chapters.map((c, i) => ({ title: c.title, level: 1, chapterIndex: i }))

  const pages = pageStart.map((block): [number, number] => {
    const ch = Math.max(0, chapterOf(block))
    return [ch, block - (ranges[ch]?.start ?? 0)]
  })
  return { chapters, toc, anchors, pages }
}

/** The manifest the normal reader uses for a PDF's reflow view. */
export function reflowManifest(m: BookManifest & { reflow: ReflowInfo }): BookManifest {
  return {
    ...m,
    language: m.reflow.language,
    toc: m.reflow.toc,
    chapters: m.reflow.chapters,
    anchors: m.reflow.anchors,
    totalWords: m.reflow.totalWords,
    pdf: undefined,
  }
}

/** Where a PDF's manifest is: imported, or a saved copy read from its own folder. */
const tableOf = (id: string) =>
  isSavedCopy(id) ? (db.savedCopies as unknown as typeof db.localBooks) : db.localBooks

/** Build and store the reflow view, unless it exists. Returns the updated manifest. */
export async function ensureReflow(
  id: string,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<BookManifest> {
  const book = await tableOf(id).get(id)
  if (!book) throw new Error('This PDF is no longer on this device')
  if (book.manifest.reflow) return book.manifest
  const original = await originalFile(id)
  if (!original) throw new Error('The PDF file is missing')

  const doc = await openPdf(await original.arrayBuffer())
  let pages: PageText[]
  try {
    pages = await extractPages(doc, onProgress, signal)
  } finally {
    void doc.loadingTask.destroy()
  }
  const blocks = analysePages(pages)
  const repaired = repairLigatures(blocks.map((x) => x.text))
  blocks.forEach((x, i) => (x.text = repaired[i]))
  const totalWords = blocks.reduce((n, x) => n + wordCount(x.text), 0)
  if (totalWords < Math.max(30, pages.length * 15))
    throw new NoTextError(
      'This PDF is scanned pages without a text layer, so it can only be shown as pages.',
    )

  const built = buildReflow(blocks, book.manifest.toc, pages.length)
  const chapters: ChapterInfo[] = built.chapters.map((c, index) => ({
    index,
    title: c.title,
    file: `reflow/ch-${index}.html`,
    words: c.words,
  }))
  const reflow: ReflowInfo = {
    chapters,
    toc: built.toc,
    anchors: built.anchors,
    totalWords,
    language: book.manifest.language !== 'und' ? book.manifest.language : navigator.language,
    pages: built.pages,
  }
  const files: BookFile[] = built.chapters.map((c, i) => ({
    bookId: id,
    path: `reflow/ch-${i}.html`,
    text: c.html,
  }))
  const manifest = { ...book.manifest, reflow }
  await db.transaction('rw', [tableOf(id), db.bookFiles], async () => {
    await db.bookFiles.bulkPut(files)
    await tableOf(id).put({ ...book, manifest })
  })
  return manifest
}

type Spot = { chapterIndex: number; block: number; offset: number }

/** The same spot in a PDF's other view: pages as printed, or its text in chapters. */
export function spotInView(spot: Spot, pages: ReflowInfo['pages'], view: 'page' | 'reflow'): Spot {
  if (view === 'reflow') {
    const [chapterIndex, block] = pages[spot.chapterIndex] ?? [0, 0]
    return { chapterIndex, block, offset: 0 }
  }
  const page = pages.findLastIndex(
    ([chapter, block]) =>
      chapter < spot.chapterIndex || (chapter === spot.chapterIndex && block <= spot.block),
  )
  return { chapterIndex: Math.max(0, page), block: 0, offset: 0 }
}

/** Remember which view a PDF opens in. Its bookmark stays at the same words. */
export async function setPdfView(id: string, view: 'page' | 'reflow') {
  const book = await tableOf(id).get(id)
  if (!book) return
  const { pdfView = 'page', reflow } = book.manifest
  await db.transaction('rw', [tableOf(id), db.bookmarks], async () => {
    await tableOf(id).put({ ...book, manifest: { ...book.manifest, pdfView: view } })
    const bookmark = await db.bookmarks.get(id)
    if (bookmark && reflow && pdfView !== view)
      await db.bookmarks.put({ ...bookmark, ...spotInView(bookmark, reflow.pages, view) })
  })
}
