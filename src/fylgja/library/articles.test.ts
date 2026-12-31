import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import type { ArticleGoal } from '../model/types.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { isLibraryFile, mergeLibraryFile } from '../sync/mergeRecords.ts'
import { Library } from './library.ts'

const source = (title: string, more = {}) => ({ id: '', title, ...more })

describe('articles to write', () => {
  it('keeps a topic with what to draw on, and changes and removes it', async () => {
    const fs = new MemoryFileStore()
    const SQL = await initSqlJs()
    const library = await Library.open(fs, SQL)
    const itemId = await library.addManual({ type: 'book', title: 'Humus', people: [] })
    const id = await library.saveArticle(null, {
      title: ' Rot ',
      sources: [source('Humus', { itemId }), source('Wild Geese', { link: 'https://a.example/' })],
    })
    const [first, second] = library.articles()[0]!.sources
    await library.saveArticle(id, {
      stage: 'writing',
      sources: [{ ...first!, used: true }, second!],
    })

    const again = await Library.open(fs, SQL)
    expect(again.problems).toEqual([])
    expect(again.articles()).toMatchObject([
      {
        title: 'Rot',
        stage: 'writing',
        sources: [{ itemId, used: true }, { title: 'Wild Geese' }],
      },
    ])
    expect([...(await again.readFiles()).keys()]).toContain(`articles/${id}.json`)
    await again.removeArticle(id)
    expect(await fs.list('articles')).toEqual([])
  })

  it('refuses an article with no topic, and a link that isn’t to the web', async () => {
    const library = await Library.open(new MemoryFileStore(), await initSqlJs())
    await expect(library.saveArticle(null, { title: ' ' })).rejects.toThrow('topic')
    const sources = [source('x', { link: 'javascript:alert(1)' })]
    await expect(library.saveArticle(null, { title: 'x', sources })).rejects.toThrow('http')
    await expect(library.saveArticle('gone', { title: 'x' })).rejects.toThrow('no longer')
    expect(library.articles()).toEqual([])
  })

  it('takes in articles from a sync', async () => {
    const library = await Library.open(new MemoryFileStore(), await initSqlJs())
    const text = JSON.stringify({
      v: 1,
      id: 'a',
      title: 'T',
      stage: 'idea',
      createdAt: '1',
      updatedAt: '1',
    })
    await library.applyFiles([{ path: 'articles/a.json', content: text }])
    expect(library.articles()).toHaveLength(1)
    await library.applyFiles([{ path: 'articles/a.json', content: null }])
    expect(library.articles()).toEqual([])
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
