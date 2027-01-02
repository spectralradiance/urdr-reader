import { mkdtemp, readdir, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryFileStore } from '../src/fylgja/storage/fileStore.ts'
import { FolderFileStore } from '../src/fylgja/storage/folderFileStore.ts'
import { serveLibrary } from './library.ts'

let base: string
let folder: string
const none = async () => new MemoryFileStore()

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'urdr-library-'))
  folder = join(base, 'Urdr')
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
  })
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) =>
    serveLibrary(folder, new Request(`http://app${path}`, init)),
  )
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(base, { recursive: true })
})

describe('the library folder', () => {
  it('keeps files, replaces them whole, and removes them', async () => {
    const fs = await FolderFileStore.open(none)
    await fs.write('items/a.json', 'one')
    expect(await fs.list('items')).toEqual(['a.json'])
    await fs.write('items/a.json', 'zwei ü')
    expect(await fs.read('items/a.json')).toBe('zwei ü')
    expect(await fs.read('items/a.json')).toBe('zwei ü')
    expect(await readdir(join(folder, 'items'))).toEqual(['a.json'])
    await fs.remove('items/a.json')
    await fs.remove('items/a.json')
    expect(await fs.read('items/a.json')).toBeNull()
    expect(await fs.list('people')).toEqual([])
  })

  it('takes over the old library once, and never overwrites what’s in the folder', async () => {
    const old = new MemoryFileStore()
    await old.write('items/a.json', 'old a')
    await old.write('people/p.json', 'old p')
    await fetch('/files/items/a.json', { method: 'PUT', body: 'mine', headers: { 'x-urdr': '1' } })
    const fs = await FolderFileStore.open(async () => old)
    expect(await fs.read('items/a.json')).toBe('mine')
    expect(await fs.read('people/p.json')).toBe('old p')
    await fs.remove('people/p.json')
    const again = await FolderFileStore.open(async () => old)
    expect(await again.read('people/p.json')).toBeNull()
  })

  it('stops when the folder has gone, and doesn’t start an empty one', async () => {
    await FolderFileStore.open(none)
    await rename(folder, `${folder} moved`)
    await expect(FolderFileStore.open(none)).rejects.toThrow('folder is missing')
    expect(await readdir(base)).toEqual(['Urdr moved'])
  })

  it('reaches nothing but library files, and only for the app', async () => {
    const ask = (path: string, method = 'GET', headers: HeadersInit = { 'x-urdr': '1' }) =>
      serveLibrary(folder, new Request(`http://app${path}`, { method, headers }))
    expect(await ask('/library')).toBeNull()
    expect((await ask('/files/items', 'GET', {}))!.status).toBe(403)
    expect((await ask('/files', 'POST', {}))!.status).toBe(403)
    // The Library page's own address, which is the app's to answer.
    expect(await ask('/files', 'GET', {})).toBeNull()
    for (const path of [
      '/files/other',
      '/files/items/a.txt',
      '/files/items/..%2fa.json',
      '/files/items/x/a.json',
      '/files/..%5citems',
    ])
      expect((await ask(path, 'DELETE'))!.status).toBe(404)
  })
})
