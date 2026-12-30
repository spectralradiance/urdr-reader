import 'fake-indexeddb/auto'
import { Dexie } from 'dexie'
import JSZip from 'jszip'
import { DOMParser } from 'linkedom'
import { afterEach, describe, expect, it } from 'vitest'
import { EPUB_READER, parseEpub, type DomParserLike } from './parse/epub.ts'

// Imported after fake-indexeddb so Dexie finds an IndexedDB to use.
const { db } = await import('../db/db.ts')
const { deleteLocalBook, importEpub, ImportError, localManifest, localText } =
  await import('./local.ts')
const { detectDrm } = await import('./parse/drm.ts')

const parser = new DOMParser() as unknown as DomParserLike

afterEach(async () => {
  db.close()
  await Dexie.delete(db.name)
  await db.open()
})

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const chapter = (n: number) => `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>c${n}</title></head><body>
<h2 id="c${n}">Chapter ${n}</h2>
<p>This is the text of chapter ${n}. It has a few sentences, enough to count words.</p>
${n === 1 ? '<p><img src="../img/map.png" alt="A map"/></p>' : ''}
</body></html>`

/** A small, valid EPUB 3, optionally with extra files (e.g. DRM markers). */
async function makeEpub(extra: Record<string, string> = {}, title = 'A Test Book') {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip')
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  )
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>Ada Writer</dc:creator><dc:language>en</dc:language></metadata>
<manifest>
<item id="nav" href="text/nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="c1" href="text/c1.xhtml" media-type="application/xhtml+xml"/>
<item id="c2" href="text/c2.xhtml" media-type="application/xhtml+xml"/>
<item id="c3" href="text/c3.xhtml" media-type="application/xhtml+xml"/>
<item id="map" href="img/map.png" media-type="image/png"/>
<item id="cover" href="img/cover.png" media-type="image/png" properties="cover-image"/>
</manifest><spine><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c3"/></spine></package>`,
  )
  zip.file(
    'OEBPS/text/nav.xhtml',
    `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>
<li><a href="c1.xhtml">Chapter 1</a></li><li><a href="c2.xhtml">Chapter 2</a></li><li><a href="c3.xhtml">Chapter 3</a></li>
</ol></nav></body></html>`,
  )
  for (const n of [1, 2, 3]) zip.file(`OEBPS/text/c${n}.xhtml`, chapter(n))
  zip.file('OEBPS/img/map.png', PNG)
  zip.file('OEBPS/img/cover.png', PNG)
  for (const [path, content] of Object.entries(extra)) zip.file(path, content)
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  return Object.assign(new Blob([bytes as Uint8Array<ArrayBuffer>]), { name: 'test-book.epub' })
}

describe('importEpub', () => {
  it('stores the book, its chapters, images, cover and original, and shelves it', async () => {
    const result = await importEpub(await makeEpub(), parser)
    expect(result).toMatchObject({ status: 'added', title: 'A Test Book' })
    const id = result.id
    expect(id).toMatch(/^epub-[0-9a-f]{16}$/)

    const manifest = await localManifest(id)
    expect(manifest.authors).toEqual(['Ada Writer'])
    expect(manifest.source).toMatchObject({ name: 'EPUB', fileName: 'test-book.epub' })
    expect(manifest.chapters).toHaveLength(3)
    expect(manifest.cover).toBe('cover.png')

    expect(await localText(id, manifest.chapters[0].file)).toContain('src="images/map.png"')
    const paths = (await db.bookFiles.where('bookId').equals(id).toArray()).map((f) => f.path)
    expect(paths).toEqual(
      expect.arrayContaining(['images/map.png', 'cover.png', 'original.epub', 'ch-2.html']),
    )
    expect(await db.shelf.get(id)).toMatchObject({ title: 'A Test Book', cover: 'cover.png' })
  })

  it('recognises the same file imported twice', async () => {
    const file = await makeEpub()
    const first = await importEpub(file, parser)
    expect(await importEpub(file, parser)).toEqual({
      status: 'exists',
      id: first.id,
      title: 'A Test Book',
    })
  })

  it('refuses DRM-protected books and files that are not EPUBs', async () => {
    await expect(
      importEpub(await makeEpub({ 'META-INF/rights.xml': '<rights/>' }), parser),
    ).rejects.toThrow(/DRM-protected \(Adobe\)/)
    const junk = Object.assign(new Blob(['hello']), { name: 'x.epub' })
    await expect(importEpub(junk, parser)).rejects.toBeInstanceOf(ImportError)
    expect(await db.localBooks.count()).toBe(0)
  })

  it('deleteLocalBook removes everything but saved quotes', async () => {
    const { id } = await importEpub(await makeEpub(), parser)
    await db.positions.put({
      bookId: id,
      chapterIndex: 1,
      block: 0,
      offset: 0,
      percent: 0.4,
      updatedAt: 1,
    })
    await db.quotes.put({
      id: 'q1',
      bookId: id,
      bookTitle: 'A Test Book',
      authors: ['Ada Writer'],
      chapterIndex: 0,
      chapterTitle: 'Chapter 1',
      text: 'This is the text',
      start: { block: 1, offset: 0 },
      end: { block: 1, offset: 16 },
      createdAt: 1,
    })
    await deleteLocalBook(id)
    expect(await db.localBooks.get(id)).toBeUndefined()
    expect(await db.bookFiles.where('bookId').equals(id).count()).toBe(0)
    expect(await db.shelf.get(id)).toBeUndefined()
    expect(await db.positions.get(id)).toBeUndefined()
    expect(await db.quotes.get('q1')).toBeDefined()
  })
})

/** A test book with an EPUB 2 contents list, and other text for its chapters if given. */
async function withContents(entries: [title: string, src: string][], extra = {}) {
  const points = entries.map(
    ([title, src]) =>
      `<navPoint><navLabel><text>${title}</text></navLabel><content src="${src}"/></navPoint>`,
  )
  return makeEpub({
    'OEBPS/text/nav.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>',
    'OEBPS/toc.ncx': `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>${points.join('')}</navMap></ncx>`,
    'OEBPS/content.opf': `<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>A Test Book</dc:title></metadata>
<manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
${[1, 2, 3].map((n) => `<item id="c${n}" href="text/c${n}.xhtml" media-type="application/xhtml+xml"/>`).join('')}
</manifest><spine toc="ncx"><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c3"/></spine></package>`,
    ...extra,
  })
}

const contentsOf = async (file: Blob) => {
  const book = await parseEpub(await file.arrayBuffer(), parser)
  return book.toc.map((e) => [e.title, e.chapterIndex, book.chapters[e.chapterIndex]?.title])
}

describe('contents lists with wrong links', () => {
  it('finds chapters by their headings when the links all lead to one place', async () => {
    const file = await withContents([
      ['Chapter 1', 'text/c1.xhtml#c1'],
      ['Chapter  2 .', 'text/c1.xhtml#gone'],
      ['Chapter 3', 'text/c1.xhtml'],
    ])
    expect(await contentsOf(file)).toEqual([
      ['Chapter 1', 0, 'Chapter 1'],
      ['Chapter 2 .', 1, 'Chapter 2 .'],
      ['Chapter 3', 2, 'Chapter 3'],
    ])
  })

  it('goes to the start of the file when only the id is missing', async () => {
    const file = await withContents([
      ['Opening', 'text/c1.xhtml#x1'],
      ['Middle', 'text/c2.xhtml#x2'],
      ['Chapter 1', 'text/c3.xhtml#x3'],
    ])
    expect(await contentsOf(file)).toEqual([
      ['Opening', 0, 'Opening'],
      ['Middle', 1, 'Middle'],
      ['Chapter 1', 2, 'Chapter 1'],
    ])
  })

  it('lists the chapters themselves when the list is only a start link', async () => {
    const page = (body: string) =>
      `<html xmlns="http://www.w3.org/1999/xhtml"><body>${body}</body></html>`
    const file = await withContents([['Start', 'text/c1.xhtml']], {
      'OEBPS/text/c2.xhtml': page('<p>Chapter 2</p><p>Chance</p><p>It begins here.</p>'),
      'OEBPS/text/c3.xhtml': page('<p>A short note, with no title.</p><p>And more.</p>'),
    })
    expect(await contentsOf(file)).toEqual([
      ['Chapter 1', 0, 'Chapter 1'],
      ['Chapter 2. Chance', 1, 'Chapter 2. Chance'],
    ])
  })
})

describe('books imported by an older version', () => {
  /** The same book as the old code left it: one chapter, with an empty contents list. */
  async function oldImport() {
    const { id } = await importEpub(await makeEpub(), parser)
    const book = (await db.localBooks.get(id))!
    const { reader: _, ...manifest } = book.manifest
    const texts = await Promise.all(manifest.chapters.map((ch) => localText(id, ch.file)))
    await db.bookFiles.bulkDelete([1, 2].map((n): [string, string] => [id, `ch-${n}.html`]))
    await db.bookFiles.put({ bookId: id, path: 'ch-0.html', text: texts.join('') })
    const chapters = [{ index: 0, title: 'Old', file: 'ch-0.html', words: 60 }]
    await db.localBooks.put({
      ...book,
      manifest: { ...manifest, title: 'My Title', toc: [], chapters },
    })
    // The paragraph of chapter 3: after 3 blocks in chapter 1, and 2 in chapter 2.
    const place = { chapterIndex: 0, block: 6, offset: 4, percent: 0.9, updatedAt: 100 }
    await db.positions.put({ bookId: id, ...place })
    return id
  }

  it('are read again when opened, keeping their title and the place in them', async () => {
    const id = await oldImport()
    const [book, again] = await Promise.all([localManifest(id, parser), localManifest(id, parser)])
    expect(again).toBe(book)
    expect(book).toMatchObject({ title: 'My Title', reader: EPUB_READER })
    expect(book.toc.map((e) => e.title)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3'])
    expect(await db.positions.get(id)).toMatchObject({
      chapterIndex: 2,
      block: 1,
      offset: 4,
      updatedAt: 101,
    })
    expect(await localText(id, 'ch-2.html')).toContain('chapter 3')
    // Once is enough.
    await localManifest(id, parser)
    expect(await db.positions.get(id)).toMatchObject({ updatedAt: 101 })
  })

  it('stay as they are when they hold saved quotes', async () => {
    const id = await oldImport()
    await db.quotes.put({
      id: 'q1',
      bookId: id,
      bookTitle: 'My Title',
      authors: [],
      chapterIndex: 0,
      chapterTitle: 'Old',
      text: 'This',
      start: { block: 6, offset: 0 },
      end: { block: 6, offset: 4 },
      createdAt: 1,
    })
    expect((await localManifest(id, parser)).chapters).toHaveLength(1)
    expect(await db.positions.get(id)).toMatchObject({ chapterIndex: 0, block: 6 })
  })
})

const zipWith = async (files: Record<string, string>) => {
  const zip = new JSZip()
  for (const [p, c] of Object.entries(files)) zip.file(p, c)
  return JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }))
}
const encryption = (algorithm: string) =>
  `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/></enc:EncryptedData></encryption>`

describe('detectDrm', () => {
  it('allows plain books and font obfuscation', async () => {
    expect(await detectDrm(await zipWith({ mimetype: 'application/epub+zip' }))).toBeNull()
    expect(
      await detectDrm(
        await zipWith({
          'META-INF/encryption.xml': encryption('http://www.idpf.org/2008/embedding'),
        }),
      ),
    ).toBeNull()
  })

  it('flags DRM licence files and real encryption', async () => {
    expect(await detectDrm(await zipWith({ 'META-INF/license.lcpl': '{}' }))).toBe('Readium LCP')
    expect(await detectDrm(await zipWith({ 'META-INF/sinf.xml': '<x/>' }))).toBe('Apple')
    expect(
      await detectDrm(
        await zipWith({
          'META-INF/encryption.xml': encryption('http://www.w3.org/2001/04/xmlenc#aes128-cbc'),
        }),
      ),
    ).toBe('encryption')
  })
})
