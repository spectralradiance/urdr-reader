// PDFs through pdf.js. Loaded on first use, so the app doesn't carry it until someone opens or
// imports a PDF. pdf.js parses in its own Web Worker.

import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { TocEntry } from './types.ts'

type Pdfjs = typeof import('pdfjs-dist')
let pdfjs: Promise<Pdfjs> | undefined

export function loadPdfjs(): Promise<Pdfjs> {
  pdfjs ??= Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default
    return lib
  })
  return pdfjs
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export class PdfPasswordError extends Error {}

/** Open a PDF from its bytes. pdf.js takes ownership of the buffer, so it gets a copy. */
export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const lib = await loadPdfjs()
  try {
    return await lib.getDocument({
      data: new Uint8Array(data.slice(0)),
      // The decoders for scans' images, put there by pwa/pdfAssets.ts.
      wasmUrl: new URL('/pdfjs/', location.href).href,
    }).promise
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new PdfPasswordError()
    throw e
  }
}

export type PdfDetails = {
  title?: string
  authors: string[]
  subjects: string[]
  pages: number
  sizes: [number, number][]
  toc: TocEntry[]
  cover?: Blob
}

/** Title, author, outline, page sizes and a cover drawn from page 1. */
export async function inspectPdf(doc: PDFDocumentProxy): Promise<PdfDetails> {
  const meta = await doc.getMetadata().catch(() => null)
  const info = (meta?.info ?? {}) as { Title?: unknown; Author?: unknown; Keywords?: unknown }

  const sizes: [number, number][] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const [x0, y0, x1, y1] = page.view
    const turned = page.rotate % 180 !== 0
    const w = Math.round(x1 - x0)
    const h = Math.round(y1 - y0)
    sizes.push(turned ? [h, w] : [w, h])
    page.cleanup()
  }

  return {
    title: text(info.Title) || undefined,
    authors: splitAuthors(text(info.Author)),
    subjects: text(info.Keywords)
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12),
    pages: doc.numPages,
    sizes,
    toc: await outlineToc(doc),
    // A cover is nice to have: never let it hold up an import.
    cover: await Promise.race([
      renderCover(doc).catch(() => undefined),
      new Promise<undefined>((resolve) => setTimeout(resolve, 10_000)),
    ]),
  }
}

export function splitAuthors(author: string): string[] {
  if (!author) return []
  return author
    .split(/\s*(?:;|&|\band\b)\s*/)
    .map((a) => a.trim())
    .filter(Boolean)
}

type OutlineItem = { title: string; dest: string | unknown[] | null; items: OutlineItem[] }
type OutlineDoc = Pick<PDFDocumentProxy, 'getOutline' | 'getDestination' | 'getPageIndex'>

/** The PDF's bookmarks as a TOC; `chapterIndex` is the 0-based page. */
export async function outlineToc(doc: OutlineDoc): Promise<TocEntry[]> {
  const outline = ((await doc.getOutline().catch(() => null)) ?? []) as OutlineItem[]
  const toc: TocEntry[] = []
  const pageOf = async (dest: OutlineItem['dest']): Promise<number | undefined> => {
    try {
      const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest
      const ref = explicit?.[0]
      if (typeof ref === 'number') return ref
      if (ref && typeof ref === 'object')
        return await doc.getPageIndex(ref as Parameters<OutlineDoc['getPageIndex']>[0])
    } catch {
      // A broken bookmark: skip it.
    }
    return undefined
  }
  const walk = async (items: OutlineItem[], level: number) => {
    for (const item of items) {
      const page = await pageOf(item.dest)
      const title = item.title.replace(/\s+/g, ' ').trim()
      if (page !== undefined && title) toc.push({ title, level, chapterIndex: page })
      await walk(item.items ?? [], level + 1)
    }
  }
  await walk(outline, 1)
  return toc
}

const COVER_WIDTH = 360

async function renderCover(doc: PDFDocumentProxy): Promise<Blob | undefined> {
  if (typeof document === 'undefined') return undefined
  const page = await doc.getPage(1)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: COVER_WIDTH / base.width })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  // The print intent draws in one go instead of pacing itself by animation frames, which
  // stop while the tab is in the background and would stall an import.
  await page.render({ canvas, viewport, intent: 'print' }).promise
  page.cleanup()
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? undefined), 'image/jpeg', 0.85))
}
