// Shared between the library build script (Node) and the app (browser).

export type TocEntry = {
  title: string
  level: number
  chapterIndex: number
  anchor?: string
}

export type ChapterInfo = {
  index: number
  title: string
  file: string
  words: number
}

export type GutenbergSource = {
  name: 'Project Gutenberg'
  ebookNo: number
  url: string
  processed: string
}

/** A file the reader opened from their device. Stored only there. */
export type FileSource = {
  name: 'EPUB' | 'PDF' | 'Markdown' | 'Text'
  fileName: string
  /** Bytes of the original file. */
  size: number
  imported: string
}

export type BookSource = GutenbergSource | FileSource

export type BookManifest = {
  id: string
  title: string
  authors: string[]
  language: string
  subjects: string[]
  collections: string[]
  description?: string
  cover?: string
  source: BookSource
  toc: TocEntry[]
  chapters: ChapterInfo[]
  /** Link targets inside the book (`#id`) mapped to the chapter that contains them. */
  anchors: Record<string, number>
  totalWords: number
  hasLicense: boolean
  /** An imported EPUB: the version of the reading code its chapters came from. */
  reader?: number
  /**
   * PDFs are shown as pages, not reflowed chapters: `chapters` is empty, and positions and TOC
   * entries use the page index where other books use the chapter index.
   */
  pdf?: PdfInfo
  /** A PDF's text laid out as chapters, once the reader has asked for it. */
  reflow?: ReflowInfo
  /** Which view a PDF opens in. */
  pdfView?: 'page' | 'reflow'
}

export type ReflowInfo = {
  chapters: ChapterInfo[]
  toc: TocEntry[]
  anchors: Record<string, number>
  totalWords: number
  language: string
  /** For each PDF page: the reflow chapter and top-level block where its text starts. */
  pages: [number, number][]
}

export type PdfInfo = {
  pages: number
  /** Each page's size in PDF points, so the page view can lay out pages before drawing them. */
  sizes: [number, number][]
}

export type CatalogEntry = Pick<
  BookManifest,
  'id' | 'title' | 'authors' | 'language' | 'subjects' | 'collections' | 'cover' | 'totalWords'
> & { ebookNo: number }

export type Catalog = {
  generated: string
  collections: { id: string; title: string; description: string }[]
  books: CatalogEntry[]
}
