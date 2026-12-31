import { describe, expect, it } from 'vitest'
import { isPaper, pictureQuads } from './dark.ts'

const pixels = (...greys: number[]) => greys.flatMap((g) => [g, g, g, 255])

describe('pictureQuads', () => {
  it('finds the fourth corner of each picture', () => {
    expect(pictureQuads([0, 0, 0, 1, 0.5, 0, 0.5, 0.5, 0.5, 1, 1, 0.5])).toEqual([
      [
        [0, 0],
        [0, 1],
        [0.5, 1],
        [0.5, 0],
      ],
      [
        [0.5, 0.5],
        [0.5, 1],
        [1, 1],
        [1, 0.5],
      ],
    ])
  })

  it('takes a page without pictures', () => {
    expect(pictureQuads(null)).toEqual([])
    expect(pictureQuads(new Float32Array(0))).toEqual([])
  })
})

describe('isPaper', () => {
  it('knows a scan, even on greyed paper, from a photograph', () => {
    expect(isPaper(pixels(255, 250, 255, 20))).toBe(true)
    expect(isPaper(pixels(190, 185, 195, 40))).toBe(true)
    expect(isPaper(pixels(30, 90, 140, 220))).toBe(false)
  })
})
