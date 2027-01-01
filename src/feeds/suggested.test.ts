import { expect, it } from 'vitest'
import { notFollowed, SUGGESTED_FEEDS, SUGGESTED_PODCASTS } from './suggested.ts'

it('suggests each feed once, by a secure address', () => {
  const urls = [...SUGGESTED_FEEDS, ...SUGGESTED_PODCASTS].map((s) => s.feedUrl)
  expect(new Set(urls).size).toBe(urls.length)
  expect(urls.filter((u) => !u.startsWith('https://'))).toEqual([])
})

it('leaves out what is followed, however its address is written', () => {
  const list = [
    { title: 'A', feedUrl: 'https://www.a.example.com/feed/', about: '' },
    { title: 'B', feedUrl: 'https://b.example.com/feed', about: '' },
  ]
  const left = notFollowed(list, [{ feedUrl: 'http://a.example.com/feed' }])
  expect(left.map((s) => s.title)).toEqual(['B'])
})
