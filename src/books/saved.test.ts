import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { db } = await import('../db/db.ts')
const { fetchChapter, loadManifest } = await import('./hosted.ts')
const { isLocalBook, originalFile } = await import('./local.ts')
const { isSavedCopy, kindOfCopy, savedCopyId, savedCopyName } = await import('./saved.ts')

afterEach(() => vi.unstubAllGlobals())

/** The desktop app's `resources` folder. */
function folder(files: Record<string, { text: string; changed: string }>) {
  const reads: string[] = []
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
    const name = decodeURIComponent(path.slice('/resources/'.length))
    const file = files[name]
    if (!file) return Promise.resolve(new Response('', { status: 404 }))
    if (init.method === 'GET') reads.push(name)
    return Promise.resolve(
      new Response(init.method === 'GET' ? file.text : null, {
        headers: { 'Last-Modified': file.changed, 'Content-Length': String(file.text.length) },
      }),
    )
  })
  return reads
}

describe('saved copies', () => {
  it('have IDs that fit in an address and give the name back', () => {
    for (const name of ['Seeds, Grief – #1 (50%) Báyò.pdf', 'ÿÿÿ???.md', 'a.txt']) {
      const id = savedCopyId(name)
      expect(id).toMatch(/^saved-[\w-]+$/)
      expect(savedCopyName(id)).toBe(name)
      expect(isSavedCopy(id)).toBe(true)
      expect(isLocalBook(id)).toBe(false)
    }
    expect([kindOfCopy('a.PDF'), kindOfCopy('a.docx')]).toEqual(['PDF', undefined])
  })

  it('open without joining the books, and are read again only when the file changes', async () => {
    const file = { text: '# Rest\n\nThe first version of it.', changed: 'Thu, 31 Dec 2026' }
    const reads = folder({ 'Rest.md': file })
    const id = savedCopyId('Rest.md')
    const text = async () => fetchChapter(id, (await loadManifest(id)).chapters[0].file)

    expect(await text()).toContain('first version')
    expect(await text()).toContain('first version')
    expect(reads).toHaveLength(1)
    file.text = '# Rest\n\nA better version of it, and longer.'
    expect(await text()).toContain('better version')
    expect(reads).toHaveLength(2)
    expect(await (await originalFile(id))!.text()).toBe(file.text)
    expect(await db.localBooks.count()).toBe(0)
    expect(await db.shelf.count()).toBe(0)
  })

  it('say when the file is missing', async () => {
    folder({})
    await expect(loadManifest(savedCopyId('Gone.pdf'))).rejects.toThrow('“Gone.pdf” isn’t in')
  })
})
