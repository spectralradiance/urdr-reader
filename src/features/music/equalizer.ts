/** foobar2000's 18 bands, half an octave apart, so its presets fit as they are. */
export const BANDS = [
  55, 77, 110, 156, 220, 311, 440, 622, 880, 1244, 1760, 2489, 3520, 4978, 7040, 9956, 14080, 19912,
]
export const MOST = 20
/** Half an octave wide. */
export const Q = 2.87

export const FLAT = BANDS.map(() => 0)
export const isFlat = (bands: readonly number[]) => bands.every((b) => b === 0)
export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** How much a peaking filter changes one frequency, in dB, by the formula browsers use. */
export function bandResponse(at: number, gain: number, frequency: number, rate: number): number {
  if (!gain) return 0
  const a = 10 ** (gain / 40)
  const w0 = (2 * Math.PI * Math.min(at, rate / 2)) / rate
  const alpha = Math.sin(w0) / (2 * Q)
  const w = (2 * Math.PI * frequency) / rate
  const power = (b0: number, b1: number, b2: number) =>
    (b0 + b1 * Math.cos(w) + b2 * Math.cos(2 * w)) ** 2 +
    (b1 * Math.sin(w) + b2 * Math.sin(2 * w)) ** 2
  const middle = -2 * Math.cos(w0)
  return (
    10 *
    Math.log10(
      power(1 + alpha * a, middle, 1 - alpha * a) / power(1 + alpha / a, middle, 1 - alpha / a),
    )
  )
}

export const response = (gains: readonly number[], frequency: number, rate: number) =>
  gains.reduce((sum, g, i) => sum + bandResponse(BANDS[i], g, frequency, rate), 0)

/**
 * The gains the filters need for the sliders to mean what they say. Neighbouring filters overlap,
 * so setting them to the sliders' own values would make a row of raised sliders far too loud.
 */
export function filterGains(wanted: readonly number[], rate: number): number[] {
  let gains = [...wanted]
  for (let i = 0; i < 40; i++) {
    const got = BANDS.map((f) => response(gains, Math.min(f, rate * 0.45), rate))
    gains = gains.map((g, b) => clamp(g + 0.6 * (wanted[b] - got[b]), -40, 40))
  }
  return gains
}

/** Slider values from a few points of a curve, given as frequency and dB. */
export function curve(...points: [frequency: number, db: number][]): number[] {
  return BANDS.map((f) => {
    const after = points.findIndex(([p]) => p >= f)
    if (after === 0) return points[0][1]
    if (after < 0) return points.at(-1)![1]
    const [[f0, a], [f1, b]] = [points[after - 1], points[after]]
    return Math.round(a + ((b - a) * Math.log(f / f0)) / Math.log(f1 / f0)) + 0 // Not -0.
  })
}

export const PRESETS: Record<string, number[]> = {
  Flat: FLAT,
  'More bass': curve([55, 7], [110, 6], [300, 1], [500, 0]),
  'Less bass': curve([55, -8], [110, -6], [300, -1], [500, 0]),
  'More treble': curve([2000, 0], [5000, 3], [10000, 6]),
  'Less treble': curve([2000, 0], [5000, -3], [10000, -7]),
  'Quiet listening': curve([55, 7], [150, 4], [500, 0], [3500, 0], [10000, 5]),
  Metal: curve(
    [55, 4],
    [110, 4],
    [300, -1],
    [700, -3],
    [1500, 0],
    [3500, 3],
    [8000, 3],
    [15000, 2],
  ),
  Rock: curve([55, 4], [150, 3], [500, -2], [1200, -1], [3000, 2], [10000, 4]),
  Electronic: curve([55, 6], [100, 5], [300, 0], [900, -2], [2500, 1], [10000, 4]),
  Classical: curve([55, 1], [300, 0], [3000, 0], [7000, -2], [15000, -3]),
  Acoustic: curve([55, 2], [150, 3], [500, 0], [2500, 1], [5000, 3], [15000, 2]),
  Voices: curve([55, -5], [150, -2], [400, 1], [1500, 4], [3500, 3], [8000, 0], [15000, -2]),
}

/** Reads a preset saved from foobar2000 (.feq): the 18 values, one to a line. */
export function parseFeq(text: string): number[] {
  const values = text.trim().split(/\s+/).map(Number)
  if (values.length !== BANDS.length || !values.every(Number.isFinite))
    throw new Error('That isn’t a foobar2000 equalizer preset.')
  return values.map((v) => clamp(v, -MOST, MOST))
}
