// Your own EPUBs, PDFs, Markdown and text files: read once on import and kept in IndexedDB,
// never uploaded. EPUBs, Markdown and text become chapters in the same shape as hosted books;
// PDFs keep their pages (see pdf.ts).

import JSZip from 'jszip'
import { db, type BookFile } from '../db/db.ts'
import { chooseMeta } from './fileNames.ts'
import { detectDrm } from './parse/drm.ts'
import { parseEpub, type DomParserLike } from './parse/epub.ts'
import { inspectPdf, openPdf, PdfPasswordError } from './pdf.ts'
import { chapterize, decodeText, markdownBlocks, textBlocks } from './textBook.ts'
import type { BookManifest, BookSource, FileSource } from './types.ts'

export const isLocalBook = (id: string) => /^(epub|pdf|md|txt)-/.test(id)

export const isFileSource = (s: BookSource): s is FileSource => 'fileName' in s

/** Where each kind of import keeps its original file. */
const ORIGINALS: Record<string, string> = {
  epub: 'original.epub',
  pdf: 'original.pdf',
  md: 'original.md',
  txt: 'original.txt',
}

export type ImportResult =
  | { status: 'added'; id: string; title: string; warnings: string[] }
  | { status: 'exists'; id: string; title: string }

export class ImportError extends Error {}

const MAX_BYTES = 1024 * 1024 * 1024

/** Hash of the file's bytes, so importing the same file twice finds the first copy. */
async function fileId(prefix: string, data: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return `${prefix}-${Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('')}`
}

type NamedFile = Blob & { name: string }

export const isPdfFile = (f: NamedFile) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf'
export const isEpubFile = (f: NamedFile) =>
  /\.epub$/i.test(f.name) || f.type === 'application/epub+zip'
export const isMarkdownFile = (f: NamedFile) =>
  /\.(md|markdown|mdown|mkd)$/i.test(f.name) || f.type === 'text/markdown'
export const isTextFile = (f: NamedFile) =>
  /\.txt$/i.test(f.name) || (f.type === 'text/plain' && !/\.\w+$/.test(f.name))
export const isBookFile = (f: NamedFile) =>
  isEpubFile(f) || isPdfFile(f) || isMarkdownFile(f) || isTextFile(f)

/** File types the import picker offers. */
export const BOOK_FILE_ACCEPT =
  '.epub,.pdf,.md,.markdown,.txt,application/epub+zip,application/pdf,text/markdown,text/plain'

/** Import an EPUB, PDF, Markdown or text file, by its name or type. */
export function importFile(file: NamedFile): Promise<ImportResult> {
  if (isPdfFile(file)) return importPdf(file)
  if (isEpubFile(file)) return importEpub(file)
  if (isMarkdownFile(file)) return importText(file, 'md')
  if (isTextFile(file)) return importText(file, 'txt')
  return Promise.reject(new ImportError('Urdr can open EPUB, PDF, Markdown and text files.'))
}

async function readFile(file: NamedFile, prefix: string) {
  if (file.size > MAX_BYTES) throw new ImportError('That file is over 1 GB.')
  const data = await file.arrayBuffer()
  const id = await fileId(prefix, data)
  const existing = await db.localBooks.get(id)
  return { data, id, existing }
}

async function storeBook(manifest: BookManifest, files: BookFile[]) {
  const now = Date.now()
  await db.transaction('rw', [db.localBooks, db.bookFiles, db.shelf], async () => {
    await db.bookFiles.bulkPut(files)
    await db.localBooks.put({ id: manifest.id, manifest, addedAt: now })
    await db.shelf.put({
      bookId: manifest.id,
      title: manifest.title,
      authors: manifest.authors,
      cover: manifest.cover,
      addedAt: now,
    })
  })
}

const today = () => new Date().toISOString().slice(0, 10)

/** Correct an imported book's title or authors; the shelf follows. */
export async function updateLocalBook(id: string, changes: { title: string; authors: string[] }) {
  await db.transaction('rw', [db.localBooks, db.shelf], async () => {
    const book = await db.localBooks.get(id)
    if (!book) return
    await db.localBooks.put({ ...book, manifest: { ...book.manifest, ...changes } })
    await db.shelf.update(id, changes)
  })
}

/** Store a PDF as-is, with its outline, page sizes and a cover drawn from page 1. */
export async function importPdf(file: NamedFile): Promise<ImportResult> {
  const { data, id, existing } = await readFile(file, 'pdf')
  if (existing) return { status: 'exists', id, title: existing.manifest.title }

  let details
  try {
    const doc = await openPdf(data)
    try {
      details = await inspectPdf(doc)
    } finally {
      void doc.loadingTask.destroy()
    }
  } catch (e) {
    if (e instanceof PdfPasswordError)
      throw new ImportError("This PDF needs a password to open, so Urdr can't read it.")
    throw new ImportError(`Couldn't read this PDF: ${e instanceof Error ? e.message : e}`)
  }
  if (!details.pages) throw new ImportError('This PDF has no pages.')

  const { title, authors } = chooseMeta(file.name, details)
  const manifest: BookManifest = {
    id,
    title,
    authors,
    language: 'und',
    subjects: details.subjects,
    collections: [],
    cover: details.cover ? 'cover.jpg' : undefined,
    source: { name: 'PDF', fileName: file.name, size: file.size, imported: today() },
    toc: details.toc,
    chapters: [],
    anchors: {},
    totalWords: 0,
    hasLicense: false,
    pdf: { pages: details.pages, sizes: details.sizes },
  }
  const files: BookFile[] = [
    { bookId: id, path: 'original.pdf', blob: new Blob([data], { type: 'application/pdf' }) },
  ]
  if (details.cover) files.push({ bookId: id, path: 'cover.jpg', blob: details.cover })
  await storeBook(manifest, files)
  return { status: 'added', id, title: manifest.title, warnings: [] }
}

/** Markdown or plain text, split into chapters at its headings. */
export async function importText(file: NamedFile, kind: 'md' | 'txt'): Promise<ImportResult> {
  const { data, id, existing } = await readFile(file, kind)
  if (existing) return { status: 'exists', id, title: existing.manifest.title }

  const text = decodeText(data)
  const { blocks, meta } = kind === 'md' ? markdownBlocks(text) : textBlocks(text)
  const { chapters, toc, anchors } = chapterize(blocks)
  const totalWords = chapters.reduce((n, ch) => n + ch.words, 0)
  if (!totalWords) throw new ImportError('This file has no text in it.')

  const { title, authors } = chooseMeta(file.name, meta)
  const manifest: BookManifest = {
    id,
    title,
    authors,
    language: meta.language ?? navigator.language,
    subjects: [],
    collections: [],
    source: {
      name: kind === 'md' ? 'Markdown' : 'Text',
      fileName: file.name,
      size: file.size,
      imported: today(),
    },
    toc,
    chapters: chapters.map((ch, index) => ({
      index,
      title: ch.title,
      file: `ch-${index}.html`,
      words: ch.words,
    })),
    anchors,
    totalWords,
    hasLicense: false,
  }
  const files: BookFile[] = [
    ...chapters.map((ch, i) => ({ bookId: id, path: `ch-${i}.html`, text: ch.html })),
    {
      bookId: id,
      path: ORIGINALS[kind],
      blob: new Blob([data], { type: kind === 'md' ? 'text/markdown' : 'text/plain' }),
    },
  ]
  await storeBook(manifest, files)
  return { status: 'added', id, title, warnings: [] }
}

const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
}
const imageBlob = (name: string, data: Uint8Array) =>
  new Blob([data as Uint8Array<ArrayBuffer>], {
    type: IMAGE_TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream',
  })

/** Parse an EPUB, refuse DRM, and store it with a place on the shelf. */
export async function importEpub(
  file: NamedFile,
  parser: DomParserLike = new DOMParser(),
): Promise<ImportResult> {
  const { data, id, existing } = await readFile(file, 'epub')
  if (existing) return { status: 'exists', id, title: existing.manifest.title }

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(data)
  } catch {
    throw new ImportError("This isn't an EPUB file (it can't be opened as one).")
  }
  const drm = await detectDrm(zip)
  if (drm)
    throw new ImportError(
      `This book is DRM-protected (${drm}), so Urdr can't open it. Books bought from most stores are; DRM-free EPUBs (Standard Ebooks, Project Gutenberg, many indie publishers) work.`,
    )

  let parsed
  try {
    parsed = await parseEpub(data, parser)
  } catch (e) {
    throw new ImportError(`Couldn't read this EPUB: ${e instanceof Error ? e.message : e}`)
  }
  const totalWords = parsed.chapters.reduce((n, ch) => n + ch.words, 0)
  if (!parsed.chapters.length || totalWords === 0)
    throw new ImportError('This EPUB has no readable text.')

  const manifest: BookManifest = {
    id,
    title: parsed.title,
    authors: parsed.authors,
    language: parsed.language,
    subjects: parsed.subjects,
    collections: [],
    description: parsed.description,
    cover: parsed.cover?.name,
    source: {
      name: 'EPUB',
      fileName: file.name,
      size: file.size,
      imported: today(),
    },
    toc: parsed.toc,
    chapters: parsed.chapters.map((ch, index) => ({
      index,
      title: ch.title,
      file: `ch-${index}.html`,
      words: ch.words,
    })),
    anchors: parsed.anchors,
    totalWords,
    hasLicense: false,
  }

  const files: BookFile[] = [
    ...parsed.chapters.map((ch, i) => ({ bookId: id, path: `ch-${i}.html`, text: ch.html })),
    ...[...parsed.images].map(([name, bytes]) => ({
      bookId: id,
      path: `images/${name}`,
      blob: imageBlob(name, bytes),
    })),
    { bookId: id, path: 'original.epub', blob: new Blob([data], { type: 'application/epub+zip' }) },
  ]
  if (parsed.cover)
    files.push({
      bookId: id,
      path: parsed.cover.name,
      blob: imageBlob(parsed.cover.name, parsed.cover.data),
    })

  await storeBook(manifest, files)
  return { status: 'added', id, title: manifest.title, warnings: parsed.warnings }
}

export async function localManifest(id: string): Promise<BookManifest> {
  const book = await db.localBooks.get(id)
  if (!book) throw new Error('This book is no longer on this device')
  return book.manifest
}

export async function localText(id: string, path: string): Promise<string> {
  const file = await db.bookFiles.get([id, path])
  if (file?.text === undefined) throw new Error(`Missing ${path}`)
  return file.text
}

/** Object URLs for a local book's images, by file name. They last for the session. */
export async function localImageUrls(id: string): Promise<Record<string, string>> {
  const files = await db.bookFiles.where('bookId').equals(id).toArray()
  const urls: Record<string, string> = {}
  for (const f of files)
    if (f.blob && f.path.startsWith('images/'))
      urls[f.path.slice('images/'.length)] = URL.createObjectURL(f.blob)
  return urls
}

export async function localFileUrl(id: string, path: string): Promise<string | null> {
  const file = await db.bookFiles.get([id, path])
  return file?.blob ? URL.createObjectURL(file.blob) : null
}

/** The original file, as imported. */
export async function originalFile(id: string): Promise<Blob | undefined> {
  const path = ORIGINALS[id.split('-')[0]]
  return path ? (await db.bookFiles.get([id, path]))?.blob : undefined
}

/**
 * Remove an imported book and everything about it except saved quotes, which are the
 * reader's own words and keep their citation.
 */
export async function deleteLocalBook(id: string) {
  await db.transaction('rw', [db.localBooks, db.bookFiles, db.shelf, db.positions], async () => {
    await db.bookFiles.where('bookId').equals(id).delete()
    await db.localBooks.delete(id)
    await db.shelf.delete(id)
    await db.positions.delete(id)
  })
}

/** Ask the browser not to clear the library when space runs low. Best effort. */
export async function persistStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted()))
      await navigator.storage.persist()
  } catch {
    // Not supported, or refused: books stay unless the browser needs the space.
  }
}
