import { describe, expect, it } from 'vitest'
import type { Article, ContentFilter, Source } from '../db/db.ts'
import { articleFilter, describeFilter, normalizeTags, passes } from './filters.ts'

const source = (id: string, tags: string[] = []): Source => ({
  id,
  feedUrl: `https://${id}.example.com/feed`,
  title: id,
  tags,
  addedAt: 0,
})

const article = (over: Partial<Article> = {}): Article => ({
  id: 'a',
  sourceId: 'news',
  guid: 'g',
  title: 'Election results are in',
  summary: 'Counting continues',
  author: 'Pat Reporter',
  categories: ['Politics', 'US'],
  fullText: true,
  publishedAt: 0,
  fetchedAt: 0,
  ...over,
})

const rule = (over: Partial<ContentFilter> = {}): ContentFilter => ({
  id: 'f',
  field: 'any',
  op: 'not_contains',
  value: 'election',
  caseSensitive: false,
  scope: { kind: 'all' },
  enabled: true,
  createdAt: 0,
  ...over,
})

describe('passes', () => {
  const news = source('news', ['daily'])

  it('hides matches for "does not contain", case-insensitively by default', () => {
    expect(passes(rule(), article(), news)).toBe(false)
    expect(passes(rule({ caseSensitive: true }), article(), news)).toBe(true)
  })

  it('keeps only matches for "contains"', () => {
    expect(passes(rule({ op: 'contains', value: 'results' }), article(), news)).toBe(true)
    expect(passes(rule({ op: 'contains', value: 'sports' }), article(), news)).toBe(false)
  })

  it('looks only at the chosen field', () => {
    expect(passes(rule({ field: 'author', value: 'election' }), article(), news)).toBe(true)
    expect(passes(rule({ field: 'author', value: 'pat' }), article(), news)).toBe(false)
    expect(passes(rule({ field: 'text', value: 'counting' }), article(), news)).toBe(false)
  })

  it('never matches across two categories', () => {
    expect(passes(rule({ field: 'category', value: 'politics' }), article(), news)).toBe(false)
    expect(passes(rule({ field: 'category', value: 'politicsus' }), article(), news)).toBe(true)
  })

  it('applies only within its scope', () => {
    const other = source('blog')
    const inTag = rule({ scope: { kind: 'tag', tag: 'daily' } })
    expect(passes(inTag, article(), news)).toBe(false)
    expect(passes(inTag, article(), other)).toBe(true)
    expect(passes(rule({ scope: { kind: 'source', sourceId: 'blog' } }), article(), news)).toBe(
      true,
    )
  })

  it('ignores disabled and empty rules', () => {
    expect(passes(rule({ enabled: false }), article(), news)).toBe(true)
    expect(passes(rule({ value: '' }), article(), news)).toBe(true)
  })
})

it('articleFilter needs every rule to pass', () => {
  const sources = new Map([['news', source('news')]])
  const keep = articleFilter(
    [rule({ value: 'weather' }), rule({ op: 'contains', field: 'author', value: 'pat' })],
    sources,
  )
  expect(keep(article())).toBe(true)
  expect(keep(article({ author: 'Sam' }))).toBe(false)
})

it('normalizeTags trims, drops "#" and duplicates', () =>
  expect(normalizeTags([' #Books', 'essays ', 'books', '', '#'])).toEqual(['Books', 'essays']))

it('describeFilter reads as a sentence', () => {
  const sources = new Map([['news', source('news')]])
  expect(describeFilter(rule(), sources)).toBe('Hide articles that mention “election”')
  const scoped = rule({
    op: 'contains',
    field: 'title',
    value: 'review',
    scope: { kind: 'source', sourceId: 'news' },
  })
  expect(describeFilter(scoped, sources)).toBe(
    'Show only articles whose title has “review” (in news)',
  )
})
