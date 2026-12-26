/** The sums behind the visualizations. */

export const LOWEST = 30
export const HIGHEST = 18_000
/** The quietest level shown, in dB below the loudest there can be. */
export const FLOOR = -80

/** Where a level falls between the floor and the loudest, from 0 to 1. */
export const height = (db: number, floor = FLOOR) => Math.min(1, Math.max(0, 1 - db / floor))

/** Loudness of each of `count` slices from low to high, evenly spaced as the ear hears them. */
export function slices(levels: Float32Array, rate: number, count: number): number[] {
  const bin = (f: number) => (f / (rate / 2)) * levels.length
  const edge = (i: number) => bin(LOWEST * (HIGHEST / LOWEST) ** (i / count))
  return Array.from({ length: count }, (_, i) => {
    const [from, to] = [edge(i), Math.min(edge(i + 1), levels.length - 1)]
    // Low slices are narrower than what was measured, so they're read between two of them.
    if (to - from < 1) {
      const at = (from + to) / 2
      const low = Math.floor(at)
      return levels[low] + (levels[low + 1] - levels[low]) * (at - low)
    }
    let most = -Infinity
    for (let b = Math.floor(from); b <= to; b++) most = Math.max(most, levels[b])
    return most
  })
}

const db = (n: number) => (n > 0 ? 20 * Math.log10(n) : -Infinity)

/** The highest point and the average level of a stretch of sound, in dB. */
export function loudness(wave: Float32Array) {
  let peak = 0
  let sum = 0
  for (const v of wave) {
    peak = Math.max(peak, Math.abs(v))
    sum += v * v
  }
  return { peak: db(peak), average: db(Math.sqrt(sum / wave.length)) }
}

/** Where to begin drawing a wave so that it stands still: the first time it rises through 0. */
export function steady(wave: Float32Array, search: number): number {
  for (let i = 1; i < search; i++) if (wave[i - 1] < 0 && wave[i] >= 0) return i
  return 0
}
