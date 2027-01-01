import { describe, expect, it } from 'vitest'
import { placeSpread, roomForTwo, spreadOf } from './layout.ts'

const letter = (n: number) => Array.from({ length: n }, (): [number, number] => [612, 792])

describe('spreadOf', () => {
  it('shows one page at a time', () => {
    expect([0, 1, 2].map((p) => spreadOf(p, 3, false))).toEqual([[0], [1], [2]])
  })

  it('pairs pages as in an open book, with the cover and an odd last page alone', () => {
    expect([0, 1, 2, 3, 4, 5].map((p) => spreadOf(p, 6, true))).toEqual([
      [0],
      [1, 2],
      [1, 2],
      [3, 4],
      [3, 4],
      [5],
    ])
  })
})

describe('roomForTwo', () => {
  it('wants a wide window and upright pages', () => {
    expect(roomForTwo(letter(9), { w: 2000, h: 770 })).toBe(true)
    expect(roomForTwo(letter(9), { w: 700, h: 770 })).toBe(false)
    expect(roomForTwo(letter(9), { w: 390, h: 780 })).toBe(false)
    expect(roomForTwo([...letter(8), [1584, 612]], { w: 1400, h: 770 })).toBe(false)
  })
})

describe('placeSpread', () => {
  const box = { w: 1400, h: 770 }

  it('keeps whole pages in view, in the middle', () => {
    const { places, width, height } = placeSpread(letter(2), box, 1)
    expect([width, height]).toEqual([1400, 770])
    const [a, b] = places
    expect(a.top).toBeCloseTo(8)
    expect(a.height).toBeCloseTo(754)
    expect(b.left - (a.left + a.width)).toBeCloseTo(4)
    expect(a.left).toBeCloseTo(1400 - (b.left + b.width))
  })

  it('grows past the box when zoomed in, without losing the left edge', () => {
    const { places, width, height } = placeSpread(letter(2), box, 2)
    expect(width).toBeGreaterThan(1400)
    expect(height).toBeCloseTo(754 * 2 + 16)
    expect(places[0].left).toBeCloseTo(8)
  })
})
