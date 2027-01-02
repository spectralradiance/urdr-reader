import { expect, it } from 'vitest'
import { height, levelAt, loudness, makeBeat, makePulse, slices, steady } from './spectrum.ts'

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

it('pulses with the loudness, without jumping, and rests in silence', () => {
  const pulse = makePulse()
  const run = (level: number, frames: number) =>
    Array.from({ length: frames }, () => pulse(level, 1 / 60))
  run(-30, 120)
  const rise = run(-12, 30)
  expect(rise[0]).toBeLessThan(0.7)
  expect(rise.at(-1)).toBeGreaterThan(0.9)
  const fall = run(-30, 60)
  expect(fall[0]).toBeGreaterThan(0.85)
  expect(fall.at(-1)).toBeLessThan(0.3)
  expect(run(-Infinity, 120).at(-1)).toBeLessThan(0.05)
})

it('keeps its pulse calm when the music hardly changes', () => {
  const pulse = makePulse()
  const all = Array.from({ length: 600 }, (_, i) => pulse(-20 + (i % 2), 1 / 60)).slice(120)
  expect(Math.max(...all) - Math.min(...all)).toBeLessThan(0.1)
})
