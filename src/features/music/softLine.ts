import { color, type Painter } from './pictures.ts'
import { softened, steady } from './spectrum.ts'

/** Nothing quieter than this is made to look louder. */
const QUIET = 0.03
/** How long the trail takes to fade, and the time between the lines it's made of, in ms. */
const TRAIL = 480
const APART = 35

/**
 * An oscilloscope with a single soft line, both sides together. It follows the shape of the sound
 * rather than every edge of it, and leaves a trail that fades.
 */
export const softLine: Painter = (c, { both }) => {
  const g = c.getContext('2d')!
  const wave = new Float32Array(both.fftSize)
  const accent = color(c, '--accent')
  let eased: number[] = []
  let trail: { at: number; points: number[] }[] = []
  let loudest = QUIET
  let last = 0

  /** One curve through the points, rounded at each. */
  const curve = (line: number[], opacity: number, width: number) => {
    const [step, middle] = [c.width / (line.length - 1), c.height / 2]
    const y = (i: number) => middle * (1 - line[i])
    g.globalAlpha = opacity
    g.lineWidth = width * window.devicePixelRatio
    g.beginPath()
    g.moveTo(0, y(0))
    for (let i = 1; i < line.length - 1; i++)
      g.quadraticCurveTo(i * step, y(i), (i + 0.5) * step, (y(i) + y(i + 1)) / 2)
    g.lineTo(c.width, y(line.length - 1))
    g.stroke()
  }

  return (now) => {
    const passed = Math.min(100, now - last)
    last = now
    const width = c.width / window.devicePixelRatio
    // The newest sound, a little more of it where there's room.
    const shown = Math.min(1600, Math.max(400, Math.round(width * 1.5)))
    both.getFloatTimeDomainData(wave)
    const newest = wave.subarray(wave.length - shown - 1024)
    const from = steady(newest, 1024)
    const count = Math.max(12, Math.round(width / 10))
    const next = softened(newest.subarray(from, from + shown), count)

    // It eases towards each new shape instead of jumping to it.
    const ease = 1 - Math.exp(-passed / 38)
    eased = next.map((v, i) => {
      const before = eased.length === count ? eased[i] : 0
      return before + (v - before) * ease
    })
    // The loudest of the last few seconds fills the row, so a quiet song is more than a flat line.
    const peak = Math.max(QUIET, ...eased.map(Math.abs))
    loudest = Math.max(peak, loudest * Math.exp(-passed / 2500))
    const points = eased.map((v) => (v / loudest) * 0.88)

    trail = trail.filter((t) => now - t.at < TRAIL && t.points.length === count)
    g.clearRect(0, 0, c.width, c.height)
    g.strokeStyle = accent
    g.lineJoin = g.lineCap = 'round'
    for (const t of trail) curve(t.points, 0.4 * (1 - (now - t.at) / TRAIL) ** 2, 1.5)
    curve(points, 0.9, 1.75)
    if (!trail.length || now - trail.at(-1)!.at >= APART) trail.push({ at: now, points })
  }
}
