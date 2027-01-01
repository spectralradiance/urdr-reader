import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import type { ArticleGoal } from '../model/types.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { isLibraryFile, mergeLibraryFile } from '../sync/mergeRecords.ts'
import { Library } from './library.ts'

const article = (more: Partial<ArticleGoal> = {}): ArticleGoal => ({
  v: 1,
  id: 'a',
  title: 'Rot',
  about: 'What the forest does with its dead.',
  stage: 'writing',
  sources: [],
  createdAt: '1',
  updatedAt: '2',
  ...more,
})
const reading = (more: object) =>
  JSON.stringify({ v: 1, id: 'r', title: 'Wild Geese', createdAt: '1', updatedAt: '1', ...more })
const openWith = async (files: Record<string, string>) => {
  const fs = new MemoryFileStore()
  for (const [path, text] of Object.entries(files)) await fs.write(path, text)
  return { fs, library: await Library.open(fs, await initSqlJs()) }
}

describe('articles to write, from before they were reading lists', () => {
  it('become lists, with everything they drew on', async () => {
    const sources = [
      { id: '1', title: 'Humus', by: 'Ann', itemId: 'book', used: true },
      { id: '2', title: 'Wild geese', by: 'Mary Oliver', link: 'https://a.example/' },
      { id: '3', title: 'New Here', by: 'Ben', link: 'https://b.example/', file: 'New.pdf' },
      { id: '4', title: 'Renamed', file: 'Same.pdf' },
      { id: '5', title: 'Book', itemId: 'book2', file: 'Excerpt.pdf' },
      { id: '6', title: 'By Another Name', link: 'https://t.example/' },
    ]
    const { fs, library } = await openWith({
      'articles/a.json': JSON.stringify(article({ sources })),
      'readings/r.json': reading({ by: 'Mary Oliver' }),
      'readings/t.json': reading({ id: 't', title: 'T', link: 'https://t.example/' }),
      'readings/s.json': reading({ id: 's', title: 'The Same', file: 'Same.md' }),
    })
    expect(library.problems).toEqual([])
    expect(library.lists()).toEqual([
      {
        ...article(),
        sources: undefined,
        sections: [],
        entries: [
          { id: '1', title: 'Humus', by: 'Ann', itemId: 'book', done: true },
          { id: '2', title: 'Wild geese', by: 'Mary Oliver', readingId: 'r' },
          { id: '3', title: 'New Here', by: 'Ben', readingId: '3' },
          { id: '4', title: 'Renamed', readingId: 's' },
          { id: '5', title: 'Book', itemId: 'book2' },
          { id: '5-copy', title: 'Book', readingId: '5' },
          { id: '6', title: 'By Another Name', readingId: 't' },
        ],
      },
    ])
    const found = (id: string) => library.readings().find((r) => r.id === id)
    expect(found('r')).toMatchObject({ title: 'Wild Geese', link: 'https://a.example/' })
    expect(found('3')).toMatchObject({ link: 'https://b.example/', file: 'New.pdf' })
    expect(found('5')).toMatchObject({ file: 'Excerpt.pdf' })
    expect(await fs.list('articles')).toEqual([])

    const again = await Library.open(fs, await initSqlJs())
    expect(again.problems).toEqual([])
    expect(again.lists()).toEqual(library.lists())
  })

  it('are taken in when another device sends one, beside what the list has by now', async () => {
    const { fs, library } = await openWith({
      'articles/a.json': JSON.stringify(article({ sources: [{ id: '1', title: 'One' }] })),
    })
    await library.saveList('a', { title: 'Rot and Return' })
    const sources = [
      { id: '1', title: 'One' },
      { id: '2', title: 'Two' },
    ]
    await library.applyFiles([
      { path: 'articles/a.json', content: JSON.stringify(article({ sources })) },
    ])
    expect(library.lists()).toMatchObject([
      { title: 'Rot and Return', entries: [{ title: 'One' }, { title: 'Two' }] },
    ])
    expect(await fs.list('articles')).toEqual([])
    await library.applyFiles([{ path: 'articles/a.json', content: null }])
    expect(library.lists()).toHaveLength(1)
  })

  it('stay where they are when one can’t be read', async () => {
    const { fs, library } = await openWith({ 'articles/a.json': '{"v":1,"id":"a"}' })
    expect(library.problems).toMatchObject([{ path: 'articles/a.json' }])
    expect(await fs.list('articles')).toEqual(['a.json'])
  })

  it('merges what two devices did', () => {
    expect(isLibraryFile('articles/a.json')).toBe(true)
    const base: ArticleGoal = {
      v: 1,
      id: 'a',
      title: 'Rot',
      about: 'first',
      stage: 'idea',
      sources: [
        { id: '1', title: 'One' },
        { id: '2', title: 'Two' },
      ],
      createdAt: '1',
      updatedAt: '1',
    }
    const merge = (ours: Partial<ArticleGoal>, theirs: Partial<ArticleGoal>) => {
      const text = (more: object) => JSON.stringify({ ...base, ...more })
      const input = {
        path: 'articles/a.json',
        base: text({}),
        ours: text(ours),
        theirs: text(theirs),
      }
      return JSON.parse(mergeLibraryFile(input).content!) as ArticleGoal
    }
    const out = merge(
      { sources: [{ id: '1', title: 'One', used: true }, base.sources[1]!], updatedAt: '2' },
      {
        sources: [base.sources[0]!, { id: '3', title: 'Three' }],
        stage: 'writing',
        updatedAt: '3',
      },
    )
    expect(out.sources).toEqual([
      { id: '1', title: 'One', used: true },
      { id: '3', title: 'Three' },
    ])
    expect(out).toMatchObject({ stage: 'writing', about: 'first', updatedAt: '3' })
    expect(merge({ about: 'mine', updatedAt: '2' }, { about: 'other', updatedAt: '3' }).about).toBe(
      'other\n\nmine',
    )
    expect(merge({ about: undefined, updatedAt: '2' }, {}).about).toBeUndefined()
  })
})
