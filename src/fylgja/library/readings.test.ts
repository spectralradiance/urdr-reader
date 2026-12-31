import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { isIn, matches, resourcesIn, topicTree, withoutTopic } from '../features/topics/topics.ts'
import type { Reading } from '../model/types.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { isLibraryFile, mergeLibraryFile } from '../sync/mergeRecords.ts'
import { Library } from './library.ts'

const open = async () => {
  const fs = new MemoryFileStore()
  const SQL = await initSqlJs()
  const library = await Library.open(fs, SQL)
  const group = await library.addField({
    name: 'Ecology',
    options: ['Water', 'Water › Salt Water', 'Rest'],
  })
  return { fs, SQL, library, group }
}

describe('readings by topic', () => {
  it('keeps a reading, and changes and removes it', async () => {
    const { fs, SQL, library, group } = await open()
    const id = await library.saveReading(null, {
      title: ' Humus ',
      kind: 'Essay',
      fields: { [group.id]: ['rest'] },
    })
    await library.saveReading(id, { about: 'Soil and grief.' })

    const again = await Library.open(fs, SQL)
    expect(again.problems).toEqual([])
    expect(again.readings()).toMatchObject([
      {
        id,
        title: 'Humus',
        kind: 'Essay',
        about: 'Soil and grief.',
        fields: { [group.id]: ['Rest'] },
      },
    ])
    expect([...(await again.readFiles()).keys()]).toContain(`readings/${id}.json`)
    await again.removeReading(id)
    expect(await fs.list('readings')).toEqual([])
  })

  it('refuses one with no title, or a link that isn’t to the web', async () => {
    const { library } = await open()
    await expect(library.saveReading(null, { title: ' ' })).rejects.toThrow('title')
    await expect(library.saveReading(null, { title: 'A', link: 'file:///c' })).rejects.toThrow()
    expect(library.readings()).toEqual([])
  })

  it('shows books and readings together, a topic with those within it', async () => {
    const { library, group } = await open()
    const book = await library.addManual({ type: 'book', title: 'Undrowned', people: [] })
    await library.setCategory([book], { fieldId: group.id, name: 'Water › Salt Water' }, true)
    await library.saveReading(null, { title: 'Lake', fields: { [group.id]: ['Water'] } })
    const all = resourcesIn(library, group.id)
    expect(all.map((r) => [r.title, r.kind, isIn(r, 'Water'), isIn(r, 'Rest')])).toEqual([
      ['Lake', 'Other', true, false],
      ['Undrowned', 'Book', true, false],
    ])
    expect(all.filter((r) => matches(r, 'salt undrowned'))).toHaveLength(1)
    expect(topicTree(library.fields()[0]!.options)).toEqual([
      { name: 'Water', within: ['Water › Salt Water'] },
      { name: 'Rest', within: [] },
    ])
  })

  it('follows a category that is renamed', async () => {
    const { library, group } = await open()
    await library.saveReading(null, { title: 'Lake', fields: { [group.id]: ['Rest'] } })
    await library.changeOption(group.id, 'Rest', 'Sleep')
    expect(library.readings()[0]!.fields).toEqual({ [group.id]: ['Sleep'] })
    expect(library.optionCounts(group.id).get('Sleep')).toBe(1)
    await library.editCategory(
      { fieldId: group.id, name: 'Sleep' },
      { fieldId: group.id, name: 'Dormancy' },
    )
    expect(library.readings()[0]!.fields).toEqual({ [group.id]: ['Dormancy'] })
    await expect(
      library.editCategory({ fieldId: group.id, name: 'Dormancy' }, { name: 'Dormancy' }),
    ).rejects.toThrow('group')
  })

  it('can still find a reading whose topic or group was deleted', async () => {
    const { library, group } = await open()
    const other = await library.addField({ name: 'Craft', options: ['Verse'] })
    const lake = await library.saveReading(null, {
      title: 'Lake',
      fields: { [group.id]: ['Rest'] },
    })
    await library.saveReading(null, { title: 'Moss', fields: { [other.id]: ['Verse'] } })
    const loose = () => withoutTopic(library).map((r) => r.title)
    expect(loose()).toEqual([])
    await library.changeOption(group.id, 'Rest', null)
    expect(loose()).toEqual(['Lake'])
    await library.removeField(other.id)
    expect(loose()).toEqual(['Lake', 'Moss'])
    await library.saveReading(lake, { fields: { [group.id]: ['Water'] } })
    expect(loose()).toEqual(['Moss'])

    // Another device can delete a group before this one's readings hear of it.
    await library.applyFiles([{ path: `fields/${group.id}.json`, content: null }])
    expect(loose()).toEqual(['Lake', 'Moss'])
  })

  it('keeps both devices’ topics and both accounts when it syncs', () => {
    const base: Reading = {
      v: 1,
      id: 'r',
      title: 'Humus',
      fields: { f: ['Rot'] },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    const ours = { ...base, about: 'Soil.', fields: { f: ['Rot', 'Grief'] } }
    const theirs = {
      ...base,
      about: 'Mourning.',
      fields: { f: ['Rot', 'Joy'] },
      updatedAt: '2026-01-02T00:00:00.000Z',
    }
    const text = JSON.stringify
    const path = 'readings/r.json'
    const out = mergeLibraryFile({
      path,
      base: text(base),
      ours: text(ours),
      theirs: text(theirs),
      ourWhere: 'here',
      theirWhere: 'there',
    } as Parameters<typeof mergeLibraryFile>[0])
    const merged = JSON.parse(out.content!) as Reading
    expect(merged.about).toBe('Mourning.\n\nSoil.')
    expect(merged.fields!.f!.toSorted()).toEqual(['Grief', 'Joy', 'Rot'])
    expect(isLibraryFile(path)).toBe(true)
  })
})
