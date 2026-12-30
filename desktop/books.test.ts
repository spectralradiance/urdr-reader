import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { desktopBooks } from '../src/books/bookFolder.ts'
import { serveBooks } from './books.ts'

let base: string
let folder: string
const trash = vi.fn((path: string) => rm(path))

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'urdr-books-'))
  folder = join(base, 'books')
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) =>
    serveBooks(folder, new Request(`http://app${path}`, init), trash),
  )
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(base, { recursive: true })
})

it('lists, writes, reads, renames and removes ebooks', async () => {
  expect(await desktopBooks.list()).toEqual([])
  const data = new Uint8Array([0, 255, 3])
  await desktopBooks.write('Ä #1 100%.epub', new Blob([data]))
  expect(await desktopBooks.list()).toEqual([{ name: 'Ä #1 100%.epub', size: 3 }])
  expect(await (await desktopBooks.read('Ä #1 100%.epub')).bytes()).toEqual(data)
  await desktopBooks.write('b.epub', new Blob([]))
  await expect(desktopBooks.rename('b.epub', 'ä #1 100%.epub')).rejects.toThrow('taken')
  await desktopBooks.rename('b.epub', 'ç.epub')
  await desktopBooks.remove('ç.epub')
  expect(trash).toHaveBeenCalledOnce()
  expect(await readdir(folder)).toEqual(['Ä #1 100%.epub'])
})

it('reaches nothing outside the folder and answers no other page', async () => {
  await expect(desktopBooks.read('../secret.txt')).rejects.toThrow()
  await expect(desktopBooks.write('run.exe', new Blob([]))).rejects.toThrow()
  const other = await serveBooks(folder, new Request('http://app/book-files'), trash)
  expect(other?.status).toBe(403)
})
