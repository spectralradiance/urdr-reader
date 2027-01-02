import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runTool } from '@norn-apps/ai-core'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { urdrTools } from './assistantTools.ts'
import { shownPage } from './shownPage.ts'

const then = { createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z' }
const item = (id: string, title: string, more: object = {}) => ({
  v: 1,
  id,
  type: 'book',
  title,
  status: 'done',
  externalIds: {},
  tags: [],
  credits: [
    {
      personId: 'p1',
      role: 'author',
    },
  ],
  editedFields: [],
  ...then,
  ...more,
})
const quote = (id: string, text: string, more: object = {}) => ({ id, text, ...then, ...more })

let folder: string
let ask: (name: string, input?: object) => Promise<{ content: string; isError: boolean }>
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'urdr-assistant-'))
  const put = async (path: string, text: string | object) => {
    await mkdir(join(folder, path, '..'), { recursive: true })
    await writeFile(join(folder, path), typeof text === 'string' ? text : JSON.stringify(text))
  }
  await put('people/p1.json', { v: 1, id: 'p1', name: 'Ada Reed', externalIds: {} })
  await put('fields/f1.json', {
    v: 1,
    id: 'f1',
    name: 'Topic',
    options: ['Water'],
    showInList: true,
    ...then,
  })
  await put(
    'items/i1.json',
    item('i1', 'The Long Stream', {
      rating: 4,
      review: 'Slow, and worth it.',
      notes: 'Every river is a border.',
      fields: { f1: ['Water'] },
      reads: [
        {
          id: 'r',
          started: '2026-02-01',
          finished: '2026-03-04',
        },
      ],
      quotes: [
        quote('q1', 'We step twice into the river.', {
          location: 'p. 9',
          note: 'Use it.',
        }),
      ],
    }),
  )
  await put(
    'items/i2.json',
    item('i2', 'Stone', {
      status: 'in-progress',
      progress: { percent: 40, updatedAt: then.updatedAt },
    }),
  )
  await put('items/i3.json', '{ half a rec')
  await put('readings/e1.json', {
    v: 1,
    id: 'e1',
    title: 'On Water',
    by: 'Lin',
    kind: 'Essay',
    file: 'On Water.md',
    ...then,
  })
  await put('readings/e2.json', { v: 1, id: 'e2', title: 'Sly', file: '../secret.md', ...then })
  await put('secret.md', 'Not for this.')
  await put('resources/On Water.md', `# On Water\n\n${'It finds its level. '.repeat(900)}`)
  await put('lists/l1.json', {
    v: 1,
    id: 'l1',
    title: 'River essay',
    stage: 'idea',
    ...then,
    sections: [
      {
        id: 's',
        name: 'First',
      },
    ],
    entries: [
      {
        id: 'a',
        section: 's',
        title: 'On Water',
        readingId: 'e1',
        note: 'The opening',
      },
      {
        id: 'b',
        title: 'The Long Stream',
        itemId: 'i1',
        done: true,
      },
    ],
  })
  const tools = urdrTools({ library: folder, resources: join(folder, 'resources') })
  ask = (name, input = {}) => runTool(tools, name, input, { app: 'test', by: 'Test' })
})
afterEach(() => rm(folder, { recursive: true, force: true }))

it('finds works, quotes and lists by what’s in them', async () => {
  const found = JSON.parse((await ask('search', { words: 'rivers' })).content)
  expect(found.works).toEqual([
    expect.objectContaining({
      link: 'norn://urdr/item/i1',
      title: 'The Long Stream',
      by: 'Ada Reed',
      status: 'finished',
      around: 'Every river is a border.',
    }),
  ])
  expect(found.quotes).toEqual([
    expect.objectContaining({
      link: 'norn://urdr/quotes/q1',
      from: 'The Long Stream',
      usersNote: 'Use it.',
    }),
  ])
  expect(found.readingLists).toEqual([{ link: 'norn://urdr/lists?list=l1', title: 'River essay' }])
  // By a category, and by who wrote it.
  expect(JSON.parse((await ask('search', { words: 'water' })).content).works).toHaveLength(1)
  expect(JSON.parse((await ask('search', { words: 'reed' })).content).works).toHaveLength(2)
})

it('lists works by where they are', async () => {
  const titles = async (input: object) =>
    JSON.parse((await ask('list_works', input)).content).works.map(
      (w: { title: string }) => w.title,
    )
  expect(await titles({ status: 'in progress' })).toEqual(['Stone'])
  expect(await titles({ finished_in: '2026' })).toEqual(['The Long Stream'])
  expect(await titles({ finished_in: '2025' })).toEqual([])
  expect(await titles({ category: 'water', kind: 'book' })).toEqual(['The Long Stream'])
})

it('reads a work, a list and a saved text', async () => {
  const work = JSON.parse((await ask('read_work', { work: 'long stream' })).content)
  expect(work).toMatchObject({
    categories: { Topic: ['Water'] },
    usersReview: 'Slow, and worth it.',
    timesRead: [{ finished: '2026-03-04' }],
    quotes: [{ where: 'p. 9' }],
  })
  const list = JSON.parse((await ask('reading_lists', { list: 'River essay' })).content)
  expect(list.sections[0].entries[0]).toMatchObject({ link: 'norn://urdr/reading/e1' })
  expect(list.entries[0]).toMatchObject({ done: true, link: 'norn://urdr/item/i1' })
  const text = JSON.parse((await ask('read_saved_text', { reading: 'On Water', part: 2 })).content)
  expect(text).toMatchObject({ part: 2, parts: 2 })
  expect(await ask('read_work', { work: 'Nothing' })).toMatchObject({ isError: true })
})

it('reads no file but those in the library, and changes nothing', async () => {
  expect((await ask('read_saved_text', { reading: 'Sly' })).content).not.toContain('Not for this')
  const before = (await readdir(folder, { recursive: true })).toSorted()
  await ask('search', { words: 'river' })
  expect((await readdir(folder, { recursive: true })).toSorted()).toEqual(before)
})

it('shows only its own pages when it’s asked to', () => {
  const show = (page: string) => shownPage(['Urdr.exe', `--show=${page}`])
  expect(show('item/i1')).toBe('/item/i1')
  expect(show('lists?list=l1')).toBe('/lists?list=l1')
  for (const page of ['settings', '//example.com', 'item/../settings', 'item/a?b=c', ''])
    expect(show(page)).toBeUndefined()
  expect(shownPage(['Urdr.exe'])).toBeUndefined()
})
