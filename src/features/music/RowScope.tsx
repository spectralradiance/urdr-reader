import { useRef } from 'react'
import { color, type Painter } from './pictures.ts'
import { steady } from './spectrum.ts'
import { usePicture } from './usePicture.ts'

/** Nothing quieter than this is made to look louder. */
const QUIET = 0.12

/** An oscilloscope with a single line, both sides together, that fades out at its ends. */
const line: Painter = (c, { both }) => {
  const g = c.getContext('2d')!
  const wave = new Float32Array(both.fftSize)
  const accent = color(c, '--accent')
  // The loudest of the last few seconds fills the row, so a quiet song is more than a flat line.
  let loudest = QUIET
  let last = 0
  return (now) => {
    const [w, h] = [c.width, c.height]
    // The newest sound, a little wider where there's more room.
    const shown = Math.min(1600, Math.max(400, Math.round((w / window.devicePixelRatio) * 2)))
    both.getFloatTimeDomainData(wave)
    const newest = wave.subarray(wave.length - shown - 1024)
    const from = steady(newest, 1024)
    let peak = QUIET
    for (const v of newest) peak = Math.max(peak, Math.abs(v))
    loudest = Math.max(peak, loudest * Math.exp(-Math.min(0.1, (now - last) / 1000) / 4))
    last = now
    g.clearRect(0, 0, w, h)
    g.strokeStyle = accent
    g.lineWidth = 1.5 * window.devicePixelRatio
    g.lineJoin = 'round'
    g.beginPath()
    for (let i = 0; i < shown; i++)
      g.lineTo((i / (shown - 1)) * w, (h / 2) * (1 - (newest[from + i] / loudest) * 0.88))
    g.stroke()
  }
}

/** The sound of the song that's playing, drawn in its row. */
export function RowScope({ playing }: { playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  usePicture(canvas, line, playing)
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="size-full mask-x-from-90% mask-x-to-100% motion-reduce:hidden"
    />
  )
}
