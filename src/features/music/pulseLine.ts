import { color, type Painter } from './pictures.ts'
import { loudness, makePulse } from './spectrum.ts'

/** How bright the line is at its faintest and its brightest. */
const [FAINT, BRIGHT] = [0.15, 1]

/** A straight line that stays where it is and brightens and dims with the music. */
export const pulseLine: Painter = (c, { both }) => {
  const g = c.getContext('2d')!
  const wave = new Float32Array(both.fftSize)
  // Only the newest sound, which comes last, so that the line is in time with what's heard.
  const newest = wave.subarray(-4096)
  const accent = color(c, '--accent')
  const pulse = makePulse()
  let last = 0
  return (now) => {
    const passed = Math.min(0.1, (now - last) / 1000)
    last = now
    both.getFloatTimeDomainData(wave)
    const thick = Math.max(1, Math.round(2 * window.devicePixelRatio))
    g.clearRect(0, 0, c.width, c.height)
    g.fillStyle = accent
    g.globalAlpha = FAINT + (BRIGHT - FAINT) * pulse(loudness(newest).average, passed)
    g.fillRect(0, Math.round((c.height - thick) / 2), c.width, thick)
  }
}
