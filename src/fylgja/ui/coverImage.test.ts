import { expect, it } from 'vitest'
import { coverSizes, titleHue } from './coverImage.ts'

it('offers both sizes of an Open Library cover', () => {
  expect(coverSizes('https://covers.openlibrary.org/b/id/8064205-M.jpg')?.srcSet).toBe(
    'https://covers.openlibrary.org/b/id/8064205-M.jpg 180w, https://covers.openlibrary.org/b/id/8064205-L.jpg 360w',
  )
})

it('leaves other pictures as they are', () => {
  expect(coverSizes('https://example.com/a-M.jpg')).toBeUndefined()
  expect(coverSizes('blob:urdr://app/1')).toBeUndefined()
})

it('gives a title one colour', () => {
  expect(titleHue('Wild Hope')).toBe(titleHue('Wild Hope'))
  expect(titleHue('')).toBeTypeOf('number')
})
