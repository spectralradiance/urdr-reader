import { describe, expect, it } from 'vitest'
import { readAmbient } from './ambient.ts'
import { NOISE, seamless, wandering } from './sounds.ts'

describe('what was chosen', () => {
  it('is remembered, but never starts by itself', () => {
    expect(readAmbient('{"playing":true,"volume":0.3,"levels":{"rain":0.5,"fire":1}}')).toEqual({
      playing: false,
      volume: 0.3,
      levels: { rain: 0.5, fire: 1 },
    })
  })

  it('leaves out anything odd', () => {
    const none = { playing: false, volume: 0.8, levels: {} }
    for (const text of [null, 'null', '{', '{"volume":"loud","levels":{"rain":"x","traffic":1}}'])
      expect(readAmbient(text)).toEqual(none)
    expect(readAmbient('{"volume":9,"levels":{"wind":-2}}')).toMatchObject({
      volume: 1,
      levels: { wind: 0 },
    })
  })
})

it('wanders smoothly and comes back to where it began', () => {
  const values = [0, 10, 4]
  expect([0, 1, 2, 3].map((t) => wandering(values, t))).toEqual([0, 10, 4, 0])
  expect(wandering(values, 0.5)).toBeCloseTo(5)
})

it('joins a loop’s end to its beginning', () => {
  // A steady rise, cut off: played round, it would jump from 99 back to 0.
  const out = seamless(
    Float32Array.from({ length: 110 }, (_, i) => i),
    100,
  )
  expect(out).toHaveLength(100)
  expect(out[0]).toBe(100)
  expect(out[99]).toBe(99)
})

it('makes noises about as loud as each other, which never crackle', () => {
  for (const make of Object.values(NOISE)) {
    const data = make(48000 * 5)
    const loudness = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length)
    expect(loudness).toBeGreaterThan(0.08)
    expect(loudness).toBeLessThan(0.4)
    expect(data.every((v) => Math.abs(v) < 1.5)).toBe(true)
  }
})
