import { EMPTY_BASE, MemoryRemote, sync, type SyncBase } from '@norn-apps/git-sync'
import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { Library } from '../library/library.ts'
import type { Item } from '../model/types.ts'
import type { ResultDetails } from '../sources/provider.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { toFileText } from '../storage/files.ts'
import {
  isLibraryFile,
  mergeItemFiles,
  mergeLibraryFile,
  mergeTags,
  type SyncConflict,
} from './mergeRecords.ts'

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})

const base: Item = {
  v: 1,
  id: 'a1',
  type: 'book',
  title: 'Dune',
  year: 1965,
  status: 'todo',
  externalIds: { openLibrary: 'OL1W' },
  credits: [],
  tags: ['sci-fi'],
  editedFields: [],
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
}

const at = (minute: number) => new Date(Date.UTC(2026, 10, 30, 11, minute)).toISOString()
const file = (item: Item) => toFileText(item)
const mergeOf = (b: Item | null, o: Item | null, t: Item | null) => {
  const out = mergeItemFiles({
    path: 'items/a1.json',
    base: b && file(b),
    ours: o && file(o),
    theirs: t && file(t),
  })
  return {
    item: out.content === null ? null : (JSON.parse(out.content) as Item),
    conflicts: out.conflicts ?? [],
  }
}

describe('mergeTags', () => {
  it('keeps additions and removals from both sides, ignoring case', () => {
    expect(mergeTags(['a', 'b', 'c'], ['a', 'B', 'x'], ['a', 'b', 'y'])).toEqual([
      'a',
      'B',
      'x',
      'y',
    ])
  })
})

describe('merging an item edited on two devices', () => {
  it('takes each side’s own changes without a conflict', () => {
    const { item, conflicts } = mergeOf(
      base,
      { ...base, status: 'done', tags: ['sci-fi', 'desert'], updatedAt: at(1) },
      { ...base, rating: 5, notes: 'Great', tags: [], updatedAt: at(2) },
    )
    expect(conflicts).toEqual([])
    expect(item).toMatchObject({
      status: 'done',
      rating: 5,
      notes: 'Great',
      tags: ['desert'],
      updatedAt: at(2),
    })
  })

  it('lets the later edit win a field changed on both sides, and records the other', () => {
    const { item, conflicts } = mergeOf(
      base,
      { ...base, notes: 'mine', updatedAt: at(5) },
      { ...base, notes: 'theirs', updatedAt: at(3) },
    )
    expect(item?.notes).toBe('mine')
    expect(conflicts).toEqual<SyncConflict[]>([
      {
        path: 'items/a1.json',
        title: 'Dune',
        field: 'notes',
        kept: 'mine',
        other: 'theirs',
        otherFrom: 'another device',
      },
    ])

    const later = mergeOf(
      base,
      { ...base, rating: 2, updatedAt: at(1) },
      { ...base, rating: 4, updatedAt: at(9) },
    )
    expect(later.item?.rating).toBe(4)
    expect(later.conflicts[0]).toMatchObject({
      field: 'rating',
      kept: 4,
      other: 2,
      otherFrom: 'this device',
    })
  })

  it('keeps an item edited on one device and removed on the other', () => {
    const { item, conflicts } = mergeOf(base, null, { ...base, status: 'done', updatedAt: at(1) })
    expect(item?.status).toBe('done')
    expect(conflicts[0]).toMatchObject({ field: 'removed', otherFrom: 'this device' })
  })

  it('combines hand-edited fields and keeps the earliest creation time', () => {
    const { item } = mergeOf(
      base,
      { ...base, title: 'Dune!', editedFields: ['title'], updatedAt: at(1) },
      {
        ...base,
        year: 1966,
        editedFields: ['year'],
        createdAt: '2026-11-29T00:00:00.000Z',
        updatedAt: at(2),
      },
    )
    expect(item).toMatchObject({
      title: 'Dune!',
      year: 1966,
      createdAt: '2026-11-29T00:00:00.000Z',
    })
    expect(item?.editedFields.toSorted()).toEqual(['title', 'year'])
  })

  it('keeps this device’s copy when the other can’t be read', () => {
    const out = mergeItemFiles({
      path: 'items/a1.json',
      base: null,
      ours: file(base),
      theirs: '{"v":9}',
    })
    expect(out.content).toBe(file(base))
    expect(out.conflicts?.[0]?.field).toBe('file')
  })
})

describe('isLibraryFile', () => {
  it('takes item and person files only', () => {
    expect(isLibraryFile('items/x.json')).toBe(true)
    expect(isLibraryFile('people/x.json')).toBe(true)
    expect(isLibraryFile('README.md')).toBe(false)
    expect(isLibraryFile('items/sub/x.json')).toBe(false)
  })
})

const book = (id: string, title: string): ResultDetails => ({
  sourceId: id,
  type: 'book',
  title,
  externalIds: { openLibrary: id },
  credits: [{ name: 'Frank Herbert', role: 'author', externalIds: { openLibrary: 'A1' } }],
  subjects: [],
})

async function device(remote: MemoryRemote, prefix: string) {
  let n = 0
  let minute = 0
  const library = await Library.open(new MemoryFileStore(), SQL, {
    newId: () => `${prefix}-${++n}`,
    now: () => new Date(Date.UTC(2026, 10, 30, 12, minute++)),
  })
  let syncBase: SyncBase = EMPTY_BASE
  const run = () =>
    library.exclusive(async () => {
      const result = await sync<SyncConflict>({
        remote,
        branch: 'main',
        base: syncBase,
        include: isLibraryFile,
        merge: mergeLibraryFile,
        message: 'Update library from Fylgja',
        local: { read: () => library.readFiles(), apply: (c) => library.applyFiles(c) },
      })
      syncBase = result.base
      return result
    })
  return { library, run }
}

/** Two devices, each with its own library, syncing through one repository. */
describe('two devices', () => {
  it('shares saves, edits and removals, and merges edits to the same item', async () => {
    const remote = new MemoryRemote()
    const a = await device(remote, 'a')
    const b = await device(remote, 'b')

    const dune = await a.library.save(book('OL1W', 'Dune'))
    await a.run()
    await b.run()
    expect(b.library.items().map((i) => i.title)).toEqual(['Dune'])
    expect(b.library.items()[0]?.people).toEqual(['Frank Herbert'])

    // Both edit Dune; b also adds a book.
    await a.library.update(dune.id, { status: 'done', notes: 'from a' })
    await b.library.update(dune.id, { rating: 5, notes: 'from b' })
    await b.library.save(book('OL2W', 'Dune Messiah'))
    await a.run()
    const fromB = await b.run()
    expect(fromB.merged.map((m) => m.path)).toEqual([`items/${dune.id}.json`])
    expect(fromB.merged[0]?.conflicts.map((c) => c.field)).toEqual(['notes'])
    await a.run()

    for (const d of [a, b]) {
      const item = d.library.getItem(dune.id)!
      // A's note was saved later by its clock (12:01 against 12:00), so it wins.
      expect(item).toMatchObject({ status: 'done', rating: 5, notes: 'from a' })
      expect(
        d.library
          .items()
          .map((i) => i.title)
          .toSorted(),
      ).toEqual(['Dune', 'Dune Messiah'])
    }

    // A removal travels too, and the shared author stays while still credited.
    await a.library.remove(dune.id)
    await a.run()
    await b.run()
    expect(b.library.items().map((i) => i.title)).toEqual(['Dune Messiah'])
    expect(b.library.getItem(dune.id)).toBeUndefined()
    expect(Object.keys(await remote.files()).filter((p) => p.startsWith('people/'))).toHaveLength(1)
  })
})
