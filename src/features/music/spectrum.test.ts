import { expect, it } from 'vitest'
import { height, levelAt, loudness, makeBeat, slices, softened, steady } from './spectrum.ts'

const sine = (n: number, turns: number, tall = 1) =>
  Float32Array.from({ length: n }, (_, i) => tall * Math.sin((2 * Math.PI * turns * i) / n))

it('puts a tone in the slice for its pitch', () => {
  const levels = new Float32Array(4096).fill(-100)
  levels[Math.round((1000 / 22050) * 4096)] = -10
  const all = slices(levels, 44100, 64)
  const loud = all.flatMap((v, i) => (v > -50 ? [i] : []))
  const expected = Math.floor((Math.log(1000 / 30) / Math.log(18000 / 30)) * 64)
  expect(loud.length).toBeLessThanOrEqual(2)
  expect(loud).toContain(expected)
  expect(all.every(Number.isFinite)).toBe(true)
})

it('measures peaks and averages', () => {
  const { peak, average } = loudness(sine(1000, 10, 0.5))
  expect(peak).toBeCloseTo(-6.02, 1)
  expect(average).toBeCloseTo(-9.03, 1)
  expect(height(loudness(new Float32Array(8)).peak)).toBe(0)
})

it('begins a wave where it rises', () => {
  const wave = sine(1000, 4).map((v) => -v)
  expect(Math.abs(steady(wave, 500) - 125)).toBeLessThanOrEqual(1)
})

it('reads the level at a pitch', () => {
  const levels = new Float32Array(4096).fill(-100)
  levels[Math.round((880 / 22050) * 4096)] = -10
  expect(levelAt(levels, 44100, 880)).toBeGreaterThan(-60)
  expect(levelAt(levels, 44100, 440)).toBe(-100)
  expect(Number.isFinite(levelAt(levels, 44100, 30_000))).toBe(true)
})

it('feels a beat when the bass jumps, but not when it stays loud', () => {
  const beat = makeBeat()
  for (let i = 0; i < 60; i++) beat(0.3, 1 / 60)
  expect(beat(0.8, 1 / 60)).toBe(1)
  for (let i = 0; i < 120; i++) beat(0.8, 1 / 60)
  expect(beat(0.8, 1 / 60)).toBeLessThan(0.05)
})

it('softens a wave: slow swings stay, sharp edges go', () => {
  const slow = softened(sine(1200, 3), 60)
  expect(slow).toHaveLength(60)
  expect(Math.max(...slow)).toBeGreaterThan(0.9)
  expect(Math.max(...softened(sine(1200, 200), 60).map(Math.abs))).toBeLessThan(0.1)
})
