// Your own EPUBs, PDFs, Markdown and text files: read once on import and kept in IndexedDB. With
// sync on, the originals also go to the user's own repository (fylgja/sync/bookSync.ts). EPUBs, Markdown and text become chapters in the same shape as hosted books;
// PDFs keep their pages (see pdf.ts).

import JSZip from 'jszip'
import { db, type BookFile } from '../db/db.ts'
import { chooseMeta } from './fileNames.ts'
import { detectDrm } from './parse/drm.ts'
import { EPUB_READER, parseEpub, type DomParserLike, type ParsedEpub } from './parse/epub.ts'
import { inspectPdf, openPdf, PdfPasswordError } from './pdf.ts'
import {
  isSavedCopy,
  kindOfCopy,
  savedCopyFile,
  savedCopyName,
  savedCopyStamp,
  forgetSavedFiles,
} from './saved.ts'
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

const REMOVED_KEY = 'books.removed'

/** Books deleted from this device by hand, so sync doesn't bring them back. */
export async function removedBooks(): Promise<Set<string>> {
  return new Set((await db.settings.get(REMOVED_KEY))?.value as string[] | undefined)
}

async function markRemoved(id: string, removed: boolean) {
  const ids = await removedBooks()
  if (ids.has(id) === removed) return
  if (removed) ids.add(id)
  else ids.delete(id)
  await db.settings.put({ key: REMOVED_KEY, value: [...ids] })
}

async function storeBook(manifest: BookManifest, files: BookFile[]) {
  const now = Date.now()
  await db.transaction('rw', [db.localBooks, db.bookFiles, db.shelf, db.settings], async () => {
    await markRemoved(manifest.id, false)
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
  const { manifest, cover } = await pdfBook(id, file.name, data)
  const files: BookFile[] = [
    { bookId: id, path: 'original.pdf', blob: new Blob([data], { type: 'application/pdf' }) },
  ]
  if (cover) files.push({ bookId: id, path: 'cover.jpg', blob: cover })
  await storeBook(manifest, files)
  return { status: 'added', id, title: manifest.title, warnings: [] }
}

async function pdfBook(id: string, fileName: string, data: ArrayBuffer) {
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

  const { title, authors } = chooseMeta(fileName, details)
  const manifest: BookManifest = {
    id,
    title,
    authors,
    language: 'und',
    subjects: details.subjects,
    collections: [],
    cover: details.cover ? 'cover.jpg' : undefined,
    source: { name: 'PDF', fileName, size: data.byteLength, imported: today() },
    toc: details.toc,
    chapters: [],
    anchors: {},
    totalWords: 0,
    hasLicense: false,
    pdf: { pages: details.pages, sizes: details.sizes },
  }
  return { manifest, cover: details.cover }
}

/** Markdown or plain text, split into chapters at its headings. */
export async function importText(file: NamedFile, kind: 'md' | 'txt'): Promise<ImportResult> {
  const { data, id, existing } = await readFile(file, kind)
  if (existing) return { status: 'exists', id, title: existing.manifest.title }
  const { manifest, files } = textBook(id, file.name, data, kind)
  const blob = new Blob([data], { type: kind === 'md' ? 'text/markdown' : 'text/plain' })
  await storeBook(manifest, [...files, { bookId: id, path: ORIGINALS[kind], blob }])
  return { status: 'added', id, title: manifest.title, warnings: [] }
}

function textBook(id: string, fileName: string, data: ArrayBuffer, kind: 'md' | 'txt') {
  const text = decodeText(data)
  const { blocks, meta } = kind === 'md' ? markdownBlocks(text) : textBlocks(text)
  const { chapters, toc, anchors } = chapterize(blocks)
  const totalWords = chapters.reduce((n, ch) => n + ch.words, 0)
  if (!totalWords) throw new ImportError('This file has no text in it.')

  const { title, authors } = chooseMeta(fileName, meta)
  const manifest: BookManifest = {
    id,
    title,
    authors,
    language: meta.language ?? navigator.language,
    subjects: [],
    collections: [],
    source: {
      name: kind === 'md' ? 'Markdown' : 'Text',
      fileName,
      size: data.byteLength,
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
  const files: BookFile[] = chapters.map((ch, i) => ({
    bookId: id,
    path: `ch-${i}.html`,
    text: ch.html,
  }))
  return { manifest, files }
}

/** A saved copy as a book the reader can open, worked out again only when its file changes. */
async function savedManifest(id: string): Promise<BookManifest> {
  const known = await db.savedCopies.get(id)
  // A computer that's asleep never answers, and there's no need to wait long for it then.
  const stamp = await savedCopyStamp(id, known ? 2000 : 15_000)
  if (known && (stamp === null || known.stamp === stamp)) return known.manifest
  if (stamp === null) throw new Error('Your computer can’t be reached, and this isn’t kept here')
  const name = savedCopyName(id)
  const kind = kindOfCopy(name)
  if (!kind) throw new Error(`Urdr can’t show “${name}” itself`)
  const data = await (await savedCopyFile(id)).arrayBuffer()
  const { manifest, files } =
    kind === 'PDF'
      ? { manifest: { ...(await pdfBook(id, name, data)).manifest, cover: undefined }, files: [] }
      : textBook(id, name, data, kind === 'Markdown' ? 'md' : 'txt')
  await db.transaction('rw', [db.savedCopies, db.bookFiles], async () => {
    await db.bookFiles.where('bookId').equals(id).delete()
    await db.bookFiles.bulkPut(files)
    await db.savedCopies.put({ id, manifest, stamp, addedAt: Date.now() })
  })
  return manifest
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
    hasLicense: false,
    ...epubContents(parsed),
  }

  const files: BookFile[] = [
    ...epubFiles(id, parsed),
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

/** What a manifest takes from the text itself. */
const epubContents = (parsed: ParsedEpub) => ({
  toc: parsed.toc,
  chapters: parsed.chapters.map((ch, index) => ({
    index,
    title: ch.title,
    file: `ch-${index}.html`,
    words: ch.words,
  })),
  anchors: parsed.anchors,
  totalWords: parsed.chapters.reduce((n, ch) => n + ch.words, 0),
  reader: EPUB_READER,
})

const epubFiles = (id: string, parsed: ParsedEpub): BookFile[] => [
  ...parsed.chapters.map((ch, i) => ({ bookId: id, path: `ch-${i}.html`, text: ch.html })),
  ...[...parsed.images].map(([name, bytes]) => ({
    bookId: id,
    path: `images/${name}`,
    blob: imageBlob(name, bytes),
  })),
]

const rereading = new Map<string, Promise<BookManifest>>()

export async function localManifest(id: string, parser?: DomParserLike): Promise<BookManifest> {
  if (isSavedCopy(id)) return savedManifest(id)
  const book = await db.localBooks.get(id)
  if (!book) throw new Error('This book is no longer on this device')
  if (!id.startsWith('epub-') || (book.manifest.reader ?? 1) >= EPUB_READER) return book.manifest
  let run = rereading.get(id)
  if (!run) {
    run = reread(book.manifest, parser ?? new DOMParser())
      .catch((e: unknown) => {
        console.error('Reading this book again failed; keeping it as it was', e)
        return book.manifest
      })
      .finally(() => rereading.delete(id))
    rereading.set(id, run)
  }
  return run
}

/**
 * A book imported by older reading code, read again from its original file, so repairs to the
 * contents reach it. The place in it moves to the same words in the new chapters. Saved quotes
 * point into the old ones, here and in the library, so a book with quotes stays as it is.
 */
async function reread(old: BookManifest, parser: DomParserLike): Promise<BookManifest> {
  const { id } = old
  const original = (await db.bookFiles.get([id, 'original.epub']))?.blob
  if (!original || (await db.quotes.where('bookId').equals(id).count())) return old
  const parsed = await parseEpub(await original.arrayBuffer(), parser)
  const contents = epubContents(parsed)
  if (!contents.totalWords) return old
  const next: BookManifest = { ...old, ...contents }

  const same = JSON.stringify([old.toc, old.chapters]) === JSON.stringify([next.toc, next.chapters])
  if (same) {
    const marked = { ...old, reader: EPUB_READER }
    await db.localBooks.where('id').equals(id).modify({ manifest: marked })
    return marked
  }

  // Blocks run in the same order through both, however they're divided into chapters.
  const blocksIn = (html: string | undefined) =>
    childCount(
      parser.parseFromString(`<!doctype html><html><body>${html ?? ''}</body></html>`, 'text/html'),
    )
  const before = await db.bookFiles.bulkGet(
    old.chapters.map((ch): [string, string] => [id, ch.file]),
  )
  const oldCounts = before.map((f) => blocksIn(f?.text))
  const newCounts = parsed.chapters.map((ch) => blocksIn(ch.html))
  const total = (counts: number[]) => counts.reduce((n, c) => n + c, 0)
  if (!total(oldCounts) || total(oldCounts) !== total(newCounts))
    throw new Error('The text divides differently from before')

  return db.transaction(
    'rw',
    [db.localBooks, db.bookFiles, db.positions, db.bookmarks, db.quotes],
    async () => {
      if (await db.quotes.where('bookId').equals(id).count()) return old
      const current = await db.localBooks.get(id)
      if (!current) return old
      // The title and authors may have been corrected since.
      const { title, authors } = current.manifest
      const manifest = { ...next, title, authors }
      await db.bookFiles.bulkDelete(old.chapters.map((ch): [string, string] => [id, ch.file]))
      await db.bookFiles.bulkPut(epubFiles(id, parsed))
      await db.localBooks.put({ ...current, manifest })
      for (const places of [db.positions, db.bookmarks]) {
        const place = await places.get(id)
        if (!place) continue
        let block = total(oldCounts.slice(0, place.chapterIndex)) + place.block
        let chapterIndex = 0
        while (chapterIndex < newCounts.length - 1 && block >= newCounts[chapterIndex])
          block -= newCounts[chapterIndex++]
        // Just newer, so the library takes the new place instead of putting the old one back.
        await places.put({ ...place, chapterIndex, block, updatedAt: place.updatedAt + 1 })
      }
      return manifest
    },
  )
}

const childCount = (doc: Document) =>
  [...doc.body.childNodes].filter((n) => n.nodeType === 1).length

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
  if (isSavedCopy(id)) return savedCopyFile(id)
  const path = ORIGINALS[id.split('-')[0]]
  return path ? (await db.bookFiles.get([id, path]))?.blob : undefined
}

/**
 * Remove an imported book and everything about it except saved quotes, which are the
 * reader's own words and keep their citation.
 */
export async function deleteLocalBook(id: string) {
  const tables = [db.localBooks, db.bookFiles, db.shelf, db.positions, db.settings]
  await db.transaction('rw', tables, async () => {
    await markRemoved(id, true)
    await db.bookFiles.where('bookId').equals(id).delete()
    await db.localBooks.delete(id)
    await db.shelf.delete(id)
    await db.positions.delete(id)
  })
}

/**
 * Takes files off this device that are kept elsewhere, to make room. Unlike deleting a book, this
 * leaves the place reached in it, so it opens there again if it's fetched back.
 */
export async function clearLocalBooks(ids: readonly string[]) {
  await db.transaction('rw', [db.localBooks, db.bookFiles, db.shelf, db.settings], async () => {
    for (const id of ids) {
      await markRemoved(id, true)
      await db.bookFiles.where('bookId').equals(id).delete()
    }
    await db.localBooks.bulkDelete([...ids])
    await db.shelf.bulkDelete([...ids])
  })
}

/** Lets sync fetch what was taken off this device once more. */
export const forgetRemoved = () => db.settings.delete(REMOVED_KEY)

/**
 * Takes saved copies that were opened off this device. Each is checked to be on the computer still;
 * returns how many were.
 */
export async function clearSavedCopies(ids: readonly string[]): Promise<number> {
  const stamps = await Promise.all(ids.map((id) => savedCopyStamp(id, 5000).catch(() => null)))
  const there = ids.filter((_, i) => stamps[i] !== null)
  await db.transaction('rw', [db.savedCopies, db.bookFiles], async () => {
    await db.bookFiles.where('bookId').anyOf(there).delete()
    await db.savedCopies.bulkDelete(there)
  })
  await forgetSavedFiles(there)
  return there.length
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
