import initSqlJs from 'sql.js'
import { afterEach, expect, it, vi } from 'vitest'
import { Library } from '../../library/library.ts'
import { MemoryFileStore } from '../../storage/fileStore.ts'
import { aimOf, plainTitle, suggester } from './suggesting.ts'

afterEach(() => vi.unstubAllGlobals())

const doc = (n: number, title: string, subject = ['Geology']) => ({
  key: `/works/OL${n}W`,
  title,
  author_name: ['Someone'],
  subject,
})

async function setup() {
  const library = await Library.open(new MemoryFileStore(), await initSqlJs())
  const book = (title: string) => library.addManual({ type: 'book', title, people: ['A'] })
  const [on, rocks, dune] = [
    await book('Stones'),
    await book('Reading the Rocks'),
    await book('Dune'),
  ]
  const list = await library.saveList(null, {
    title: 'Stone',
    about: 'Rock as elder',
    sections: [{ id: 's', name: 'Slow time' }],
    entries: [{ id: '', title: 'Stones', itemId: on }],
  })
  return { library, list, rocks, dune }
}

/** Answers as the desktop part and Open Library would. */
function answering(answers: Record<string, (body: never) => unknown>) {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const path = input.startsWith('/') ? input : 'open-library'
    asked.push(path)
    const body = init?.body ? JSON.parse(init.body as string) : undefined
    const answer = answers[path]?.(body as never)
    return answer === undefined ? new Response(null, { status: 204 }) : Response.json(answer)
  })
  return asked
}
type Asked = { works: { title: string }[] }

it('suggests from the library what isn’t on the list, and puts it there when told to', async () => {
  const { library, list, rocks } = await setup()
  const seen: string[] = []
  answering({
    '/ai/pick': ({ works }: Asked) => {
      seen.push(...works.map((w) => w.title))
      return works.map((_, i) => i)
    },
    '/ai/mark': ({ works }: Asked) => works.map((w) => (w.title === 'Dune' ? 2 : 9)),
    '/ai/why': () => ['Rocks as a record of time'],
  })
  const target = { list, section: library.lists()[0].sections[0].id }
  await suggester.suggest(library, target, 'library', 'm')
  expect(seen.toSorted()).toEqual(['Dune', 'Reading the Rocks'])
  const { found, doing, error } = suggester.now()
  expect([doing, error]).toEqual([undefined, undefined])
  expect(found).toMatchObject([{ id: rocks, why: 'Rocks as a record of time', mark: 9 }])
  await suggester.add(library, target, found[0])
  expect(library.lists()[0].entries[1]).toMatchObject({ itemId: rocks, section: target.section })
  expect(suggester.now().found[0].added).toBe(true)
})

it('finds new books, leaving out those in the library, and adds them to the catalog', async () => {
  const { library, list } = await setup()
  const asked = answering({
    '/ai/subjects': () => ['Geology'],
    '/ai/headings': ({ headings }: { headings: string[] }) => headings.slice(0, 1),
    'open-library': () => ({
      docs: [
        doc(1, 'Timefulness'),
        doc(2, 'Reading the rocks: the autobiography of the earth'),
        doc(3, 'Rocks for Kids', ['Juvenile literature']),
      ],
    }),
    '/ai/mark': ({ works }: Asked) => works.map(() => 8),
    '/ai/why': () => [null],
  })
  await suggester.suggest(library, { list }, 'new', 'm')
  const { found } = suggester.now()
  expect(found.map((s) => s.title)).toEqual(['Timefulness'])
  expect(asked).not.toContain('/ai/pick')
  expect(asked).toContain('/ai/headings')
  await suggester.add(library, { list }, found[0])
  const id = library.findItem({ openLibrary: 'OL1W' })
  expect(library.lists()[0].entries.at(-1)?.itemId).toBe(id)
})

it('knows what suggestions are for, and the same book by another subtitle', async () => {
  const { library, list } = await setup()
  await library.describeCategories(undefined, { Rock: 'Of stones' })
  expect(aimOf(library, { list })).toEqual({
    name: 'Stone',
    about: 'Rock as elder',
    has: ['Stones'],
  })
  expect(aimOf(library, { group: '', category: 'Rock' })?.about).toBe('Of stones')
  expect(aimOf(library, { list: 'gone' })).toBeUndefined()
  expect(plainTitle('The Lichen Museum: Art')).toBe(plainTitle('Lichen museum'))
})
