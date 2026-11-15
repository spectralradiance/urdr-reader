// Your own EPUBs: parsed once on import and kept in IndexedDB, never uploaded. The reader
// loads them through the same manifest/chapter shape as hosted books.

import JSZip from 'jszip'
import { db, type BookFile } from '../db/db.ts'
import { detectDrm } from './parse/drm.ts'
import { parseEpub, type DomParserLike } from './parse/epub.ts'
import type { BookManifest } from './types.ts'

export const isLocalBook = (id: string) => id.startsWith('epub-')

export type ImportResult =
  | { status: 'added'; id: string; title: string; warnings: string[] }
  | { status: 'exists'; id: string; title: string }

export class ImportError extends Error {}

const MAX_BYTES = 200 * 1024 * 1024

/** Hash of the file's bytes, so importing the same EPUB twice finds the first copy. */
async function epubId(data: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return `epub-${Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('')}`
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
  file: Blob & { name: string },
  parser: DomParserLike = new DOMParser(),
): Promise<ImportResult> {
  if (file.size > MAX_BYTES) throw new ImportError('That file is over 200 MB.')
  const data = await file.arrayBuffer()
  const id = await epubId(data)
  const existing = await db.localBooks.get(id)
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
      imported: new Date().toISOString().slice(0, 10),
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

  const now = Date.now()
  await db.transaction('rw', [db.localBooks, db.bookFiles, db.shelf], async () => {
    await db.bookFiles.bulkPut(files)
    await db.localBooks.put({ id, manifest, addedAt: now })
    await db.shelf.put({
      bookId: id,
      title: manifest.title,
      authors: manifest.authors,
      cover: manifest.cover,
      addedAt: now,
    })
  })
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

/** The original EPUB, as imported. */
export async function originalEpub(id: string): Promise<Blob | undefined> {
  return (await db.bookFiles.get([id, 'original.epub']))?.blob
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
