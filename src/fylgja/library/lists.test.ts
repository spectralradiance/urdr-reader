import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import type { ReadingList } from '../model/types.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { isLibraryFile, mergeLibraryFile } from '../sync/mergeRecords.ts'
import { Library } from './library.ts'

describe('reading lists', () => {
  it('keeps sections and entries in order, and changes and removes the list', async () => {
    const fs = new MemoryFileStore()
    const SQL = await initSqlJs()
    const library = await Library.open(fs, SQL)
    const id = await library.saveList(null, {
      title: ' Rot ',
      stage: 'writing',
      sections: [{ id: '', name: ' First ', topic: { group: 'g', name: 'Rot' } }],
    })
    const section = library.lists()[0].sections[0].id
    // Two at once: each is worked out from the list as the other left it.
    await Promise.all(
      ['Humus', 'Wild Geese'].map((title) =>
        library.saveList(id, (l) => ({ entries: [...l.entries, { id: '', section, title }] })),
      ),
    )

    const again = await Library.open(fs, SQL)
    expect(again.problems).toEqual([])
    expect(again.lists()).toMatchObject([
      {
        title: 'Rot',
        stage: 'writing',
        sections: [{ name: 'First', topic: { group: 'g', name: 'Rot' } }],
        entries: [
          { title: 'Humus', section },
          { title: 'Wild Geese', section },
        ],
      },
    ])
    expect([...(await again.readFiles()).keys()]).toContain(`lists/${id}.json`)

    await again.saveList(id, { sections: [] })
    expect(again.lists()[0].entries.map((e) => e.section)).toEqual([undefined, undefined])
    await again.removeList(id)
    expect(await fs.list('lists')).toEqual([])
  })

  it('refuses a list, section or entry with no name', async () => {
    const library = await Library.open(new MemoryFileStore(), await initSqlJs())
    await expect(library.saveList(null, { title: ' ' })).rejects.toThrow('name')
    const title = 'x'
    const sections = [{ id: '', name: ' ' }]
    await expect(library.saveList(null, { title, sections })).rejects.toThrow('section')
    const entries = [{ id: '', title: '' }]
    await expect(library.saveList(null, { title, entries })).rejects.toThrow('title')
    await expect(library.saveList('gone', { title })).rejects.toThrow('no longer')
    expect(library.lists()).toEqual([])
  })

  it('takes in lists from a sync', async () => {
    const library = await Library.open(new MemoryFileStore(), await initSqlJs())
    const content = JSON.stringify({ v: 1, id: 'a', title: 'T', createdAt: '1', updatedAt: '1' })
    await library.applyFiles([{ path: 'lists/a.json', content }])
    expect(library.lists()).toMatchObject([{ sections: [], entries: [] }])
    await library.applyFiles([{ path: 'lists/a.json', content: null }])
    expect(library.lists()).toEqual([])
  })

  it('merges a tick on one device with a new order and an addition on another', () => {
    expect(isLibraryFile('lists/a.json')).toBe(true)
    const [one, two, three] = ['1', '2', '3'].map((id) => ({ id, title: `T${id}` }))
    const base: ReadingList = {
      v: 1,
      id: 'a',
      title: 'Rot',
      about: 'first',
      sections: [],
      entries: [one, two],
      createdAt: '1',
      updatedAt: '1',
    }
    const merge = (ours: Partial<ReadingList>, theirs: Partial<ReadingList>) => {
      const text = (more: object) => JSON.stringify({ ...base, ...more })
      const input = {
        path: 'lists/a.json',
        base: text({}),
        ours: text(ours),
        theirs: text(theirs),
      }
      return JSON.parse(mergeLibraryFile(input).content!) as ReadingList
    }
    const ticked = { entries: [{ ...one, done: true as const }, two], updatedAt: '3' }
    const reordered = { entries: [three, two, one], updatedAt: '2' }
    const both = [three, two, { ...one, done: true }]
    expect(merge(ticked, reordered).entries).toEqual(both)
    expect(merge(reordered, ticked).entries).toEqual(both)
    expect(merge({ entries: [two], updatedAt: '2' }, {}).entries).toEqual([two])
    expect(merge({ about: undefined, updatedAt: '2' }, {}).about).toBeUndefined()
    const reworded = merge({ about: 'ours', stage: 'idea' }, { about: 'theirs', updatedAt: '2' })
    expect(reworded).toMatchObject({ about: 'theirs\n\nours', stage: 'idea' })
  })
})
