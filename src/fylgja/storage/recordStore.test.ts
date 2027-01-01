import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { RecordStore } from './recordStore.ts'

it('keeps each folder’s files, and never gives out a text from before a change', async () => {
  const store = await RecordStore.open('a')
  await store.write('items/1.json', 'one')
  await store.write('items/2.json', 'two')
  await store.write('people/1.json', 'someone')
  expect(await store.list('items')).toEqual(['1.json', '2.json'])
  expect(await store.list('goals')).toEqual([])
  await store.write('items/1.json', 'new')
  await store.remove('items/2.json')
  expect(await store.read('items/1.json')).toBe('new')
  expect(await store.read('items/2.json')).toBeNull()

  const again = await RecordStore.open('a')
  // Changed by another page between listing them and asking once more.
  await again.list('items')
  expect(await again.read('items/1.json')).toBe('new')
  await store.write('items/1.json', 'newer')
  expect(await again.read('items/1.json')).toBe('newer')
})
