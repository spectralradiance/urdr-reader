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

/** A wave as `count` points, each the average of the sound around it, so sharp edges go. */
export function softened(wave: Float32Array, count: number): number[] {
  const reach = wave.length / count
  return Array.from({ length: count }, (_, n) => {
    const middle = (n + 0.5) * reach
    let [sum, weights] = [0, 0]
    // What is nearest counts most, reaching into the neighbours on both sides.
    for (
      let i = Math.max(0, Math.ceil(middle - reach * 1.5));
      i < Math.min(wave.length, middle + reach * 1.5);
      i++
    ) {
      const weight = 1 - Math.abs(i - middle) / (reach * 1.5)
      sum += wave[i] * weight
      weights += weight
    }
    return weights ? sum / weights : 0
  })
}

/** The level at one pitch: the loudest measured within an eighth of a tone of it. */
export function levelAt(levels: Float32Array, rate: number, f: number): number {
  const bin = (hz: number) => Math.min((hz / (rate / 2)) * levels.length, levels.length - 1)
  const [from, to] = [bin(f / 2 ** (1 / 48)), bin(f * 2 ** (1 / 48))]
  if (to - from < 1) {
    const low = Math.min(Math.floor(bin(f)), levels.length - 2)
    return levels[low] + (levels[low + 1] - levels[low]) * (bin(f) - low)
  }
  let most = -Infinity
  for (let b = Math.ceil(from); b <= to; b++) most = Math.max(most, levels[b])
  return most
}

/** Follows the drums: jumps towards 1 when the bass is suddenly louder, then dies away. */
export function makeBeat() {
  let [usual, beat] = [0, 0]
  /** `bass` from 0 to 1, and the seconds since the last. */
  return (bass: number, passed: number) => {
    const jump = Math.max(0, bass - usual) * 5
    usual += (bass - usual) * Math.min(1, passed * 4)
    beat = Math.max(beat * Math.exp(-passed * 5), Math.min(1, jump))
    return beat
  }
}
