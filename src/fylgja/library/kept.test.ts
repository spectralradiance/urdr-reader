import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { Library } from './library.ts'

const open = async (fs = new MemoryFileStore()) => Library.open(fs, await initSqlJs())

describe('people whose only item is removed', () => {
  const withPerson = async () => {
    const library = await open()
    const item = await library.addManual({ type: 'book', title: 'Dune', people: ['Ann Lee'] })
    return { library, item, person: library.getItem(item)!.credits[0]!.personId }
  }

  it('go with it', async () => {
    const { library, item, person } = await withPerson()
    await library.remove(item)
    expect(library.getPerson(person)).toBeUndefined()
  })

  it('stay when they are liked', async () => {
    const { library, item, person } = await withPerson()
    await library.flagPerson(person, true)
    await library.remove(item)
    expect(library.getPerson(person)?.best).toBe(true)
  })

  it('stay when they have categories', async () => {
    const { library, item, person } = await withPerson()
    await library.categorize([person], () => ['Poets'])
    await library.remove(item)
    expect(library.getPerson(person)?.categories).toEqual(['Poets'])
  })
})

describe('an item with choices from a group', () => {
  const withGroups = async () => {
    const fs = new MemoryFileStore()
    const library = await open(fs)
    const [topic, mood] = [
      await library.addField({ name: 'Topic', options: ['Water'] }),
      await library.addField({ name: 'Mood', options: ['Calm'] }),
    ]
    const id = await library.addManual({ type: 'book', title: 'Dune', people: [] })
    await library.update(id, { fields: { [topic.id]: ['Water'] } })
    return { fs, id, topic, mood }
  }

  it('keeps them while the group’s file can’t be read', async () => {
    const { fs, id, topic, mood } = await withGroups()
    fs.files.set(`fields/${topic.id}.json`, '{ broken')
    const library = await open(fs)
    expect(library.problems).toHaveLength(1)
    await library.update(id, { fields: { [mood.id]: ['Calm'] } })
    expect(library.getItem(id)?.fields).toEqual({ [topic.id]: ['Water'], [mood.id]: ['Calm'] })
  })

  it('loses them when the group was deleted elsewhere', async () => {
    const { fs, id, topic, mood } = await withGroups()
    const library = await open(fs)
    await library.applyFiles([{ path: `fields/${topic.id}.json`, content: null }])
    await library.update(id, { fields: { [mood.id]: ['Calm'] } })
    expect(library.getItem(id)?.fields).toEqual({ [mood.id]: ['Calm'] })
  })
})
