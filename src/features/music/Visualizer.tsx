import { Maximize } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  color,
  kaleidoscope,
  mountains,
  type Painter,
  spiral,
  stereo,
  sun,
  vortex,
} from './pictures.ts'
import { sound } from './sound.ts'
import { height, HIGHEST, loudness, LOWEST, slices, steady } from './spectrum.ts'

const KINDS = {
  sun: 'Sun',
  spiral: 'Note spiral',
  mountains: 'Mountains',
  vortex: 'Vortex',
  kaleidoscope: 'Kaleidoscope',
  stereo: 'Stereo field',
  spectrum: 'Spectrum',
  spectrogram: 'Spectrogram',
  scope: 'Oscilloscope',
  meters: 'Level meters',
}
type Kind = keyof typeof KINDS
/** These need more room than the ones that read like a chart. */
const TALL = new Set<Kind>(['sun', 'spiral', 'mountains', 'vortex', 'kaleidoscope', 'stereo'])
const STORED = 'urdr.visualization'
const saved = () => {
  const kind = localStorage.getItem(STORED) ?? ''
  return kind in KINDS ? (kind as Kind) : 'spectrum'
}

/** Pictures of the music as it plays. */
export function Visualizer({ playing, caption }: { playing: boolean; caption: string }) {
  const [kind, setKind] = useState(saved)
  const [failed, setFailed] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  const [still, setStill] = useState(false)
  const run = useRef<(on: boolean) => void>(() => {})
  const on = useRef(playing)

  useEffect(() => {
    const { scopes, stop } = sound.watch()
    const c = canvas.current
    let draw: ((now: number) => void) | undefined
    try {
      if (scopes && c) draw = PAINTERS[kind](c, scopes)
    } catch (e) {
      console.warn(`${KINDS[kind]} can’t be drawn here.`, e)
    }
    if (!draw || !c) {
      setFailed(true)
      return stop
    }
    let frame = 0
    let rest: ReturnType<typeof setTimeout> | undefined
    const next = (now: number) => {
      draw(now)
      frame = requestAnimationFrame(next)
    }
    run.current = (going) => {
      clearTimeout(rest)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(next)
      // Paused, it settles and then rests.
      if (!going) rest = setTimeout(() => cancelAnimationFrame(frame), 1500)
    }
    const watcher = new ResizeObserver(() => {
      const scale = window.devicePixelRatio
      c.width = Math.max(1, Math.round(c.clientWidth * scale))
      c.height = Math.max(1, Math.round(c.clientHeight * scale))
      run.current(on.current)
    })
    watcher.observe(c)
    return () => {
      run.current = () => {}
      clearTimeout(rest)
      cancelAnimationFrame(frame)
      watcher.disconnect()
      stop()
    }
  }, [kind])

  useEffect(() => {
    on.current = playing
    run.current(playing)
  }, [playing])

  // On a full screen the buttons and the pointer go away until the mouse moves.
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined
    const wake = () => {
      clearTimeout(wait)
      setStill(false)
      if (document.fullscreenElement) wait = setTimeout(() => setStill(true), 2500)
    }
    const events = ['pointermove', 'keydown', 'fullscreenchange']
    for (const e of events) document.addEventListener(e, wake)
    return () => {
      clearTimeout(wait)
      for (const e of events) document.removeEventListener(e, wake)
    }
  }, [])

  return (
    <div
      ref={box}
      className={`flex flex-col bg-bg [&:fullscreen]:h-full [&:fullscreen]:p-6 ${TALL.has(kind) ? 'h-88' : 'h-52'} ${still ? 'cursor-none' : ''}`}
    >
      <div
        className={`mx-auto flex w-full max-w-6xl flex-wrap items-center gap-1 px-4 pt-3 text-xs transition-opacity duration-500 ${still ? 'opacity-0' : ''}`}
      >
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === kind}
            onClick={() => {
              localStorage.setItem(STORED, k)
              setKind(k)
              setFailed(false)
            }}
            className={`rounded-full px-3 py-1 ${k === kind ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}`}
          >
            {KINDS[k]}
          </button>
        ))}
        <button
          type="button"
          onClick={() =>
            void (document.fullscreenElement
              ? document.exitFullscreen()
              : box.current?.requestFullscreen())
          }
          aria-label="Full screen"
          title="Full screen"
          className="ml-auto rounded p-1.5 text-muted hover:text-fg"
        >
          <Maximize className="size-4" aria-hidden />
        </button>
      </div>
      <div className="mx-auto min-h-0 w-full max-w-6xl flex-1 px-4 py-2 in-[:fullscreen]:max-w-none">
        {failed && <p className="text-sm text-muted">This picture can’t be drawn here.</p>}
        <canvas
          // A canvas can't change between flat drawing and WebGL.
          key={kind}
          ref={canvas}
          role="img"
          aria-label={`${KINDS[kind]} of the music`}
          className="size-full"
          hidden={failed}
        />
      </div>
      <p className="hidden pt-2 text-center text-muted in-[:fullscreen]:block">{caption}</p>
    </div>
  )
}

const PAINTERS: Record<Kind, Painter> = {
  sun,
  spiral,
  mountains,
  vortex,
  kaleidoscope,
  stereo,

  spectrum(c, { both }) {
    const g = c.getContext('2d')!
    const levels = new Float32Array(both.frequencyBinCount)
    const [accent, muted] = [color(c, '--accent'), color(c, '--muted')]
    let tops: number[] = []
    let last = 0
    return (now) => {
      const scale = window.devicePixelRatio
      const label = 14 * scale
      const [w, h] = [c.width, c.height - label]
      const count = Math.max(24, Math.min(120, Math.floor(w / (9 * scale))))
      both.getFloatFrequencyData(levels)
      const bars = slices(levels, both.context.sampleRate, count).map((v) => height(v))
      const fall = Math.min(0.1, (now - last) / 1000) * 0.35
      last = now
      if (tops.length !== count) tops = bars
      tops = tops.map((t, i) => Math.max(bars[i], t - fall))
      g.clearRect(0, 0, c.width, c.height)
      const step = w / count
      g.fillStyle = accent
      bars.forEach((v, i) => g.fillRect(i * step, h * (1 - v), step - 2 * scale, h * v))
      g.fillStyle = muted
      tops.forEach((v, i) => g.fillRect(i * step, h * (1 - v) - scale, step - 2 * scale, 2 * scale))
      g.font = `${10 * scale}px sans-serif`
      for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
        const x = (Math.log(f / LOWEST) / Math.log(HIGHEST / LOWEST)) * w
        g.fillText(f < 1000 ? `${f}` : `${f / 1000}k`, x, c.height - 2 * scale)
      }
    }
  },

  spectrogram(c, { both }) {
    const g = c.getContext('2d')!
    const levels = new Float32Array(both.frequencyBinCount)
    // From the page's own color through the accent to white.
    const ramp = document.createElement('canvas')
    ramp.width = 256
    ramp.height = 1
    const r = ramp.getContext('2d')!
    const fade = r.createLinearGradient(0, 0, 256, 0)
    fade.addColorStop(0, color(c, '--bg'))
    fade.addColorStop(0.3, color(c, '--surface-2'))
    fade.addColorStop(0.75, color(c, '--accent'))
    fade.addColorStop(1, '#fff')
    r.fillStyle = fade
    r.fillRect(0, 0, 256, 1)
    const colors = r.getImageData(0, 0, 256, 1).data
    let [x, last] = [0, 0]
    return (now) => {
      // The same speed whatever the screen's.
      const step = Math.min(8, Math.floor(((now - last) / 1000) * 90 * window.devicePixelRatio))
      if (step < 1) return
      last = now
      const [w, h] = [c.width, c.height]
      if (x >= w) {
        g.drawImage(c, -step, 0)
        x = w - step
      }
      both.getFloatFrequencyData(levels)
      const column = g.createImageData(step, h)
      slices(levels, both.context.sampleRate, h).forEach((v, i) => {
        const from = Math.round(height(v) * 255) * 4
        for (let s = 0; s < step; s++)
          column.data.set(colors.subarray(from, from + 4), ((h - 1 - i) * step + s) * 4)
      })
      g.putImageData(column, x, 0)
      x += step
    }
  },

  scope(c, { left, right }) {
    const g = c.getContext('2d')!
    const wave = new Float32Array(left.fftSize)
    const [accent, line] = [color(c, '--accent'), color(c, '--border')]
    const shown = 1200
    return () => {
      const [w, h] = [c.width, c.height]
      g.clearRect(0, 0, w, h)
      g.lineWidth = 1.5 * window.devicePixelRatio
      ;[left, right].forEach((side, n) => {
        side.getFloatTimeDomainData(wave)
        const from = steady(wave, wave.length - shown)
        const middle = (h / 4) * (n * 2 + 1)
        g.strokeStyle = line
        g.beginPath()
        g.moveTo(0, middle)
        g.lineTo(w, middle)
        g.stroke()
        g.strokeStyle = accent
        g.beginPath()
        for (let i = 0; i < shown; i++)
          g.lineTo((i / (shown - 1)) * w, middle - wave[from + i] * (h / 4) * 0.95)
        g.stroke()
      })
    }
  },

  meters(c, { left, right }) {
    const g = c.getContext('2d')!
    const wave = new Float32Array(left.fftSize)
    const [accent, muted, dim] = ['--accent', '--muted', '--surface-2'].map((n) => color(c, n))
    const floor = -60
    const held = [
      { average: -Infinity, peak: -Infinity, at: 0 },
      { average: -Infinity, peak: -Infinity, at: 0 },
    ]
    let last = 0
    return (now) => {
      const scale = window.devicePixelRatio
      const passed = Math.min(0.1, (now - last) / 1000)
      last = now
      const [inset, note] = [22 * scale, 46 * scale]
      const w = c.width - inset - note
      const bar = Math.min(56 * scale, (c.height - 30 * scale) / 2)
      g.clearRect(0, 0, c.width, c.height)
      g.font = `${11 * scale}px sans-serif`
      ;[left, right].forEach((side, n) => {
        side.getFloatTimeDomainData(wave)
        const { peak, average } = loudness(wave)
        const h = held[n]
        // Needles fall slower than they rise, and the highest point stays a moment.
        h.average = Math.max(average, h.average - 30 * passed)
        if (peak >= h.peak || now - h.at > 1500) Object.assign(h, { peak, at: now })
        const y = n * (bar + 8 * scale)
        g.fillStyle = dim
        g.fillRect(inset, y, w, bar)
        g.fillStyle = accent
        g.fillRect(inset, y, w * height(h.average, floor), bar)
        g.fillStyle = h.peak > -0.1 ? '#e5484d' : muted
        if (h.peak > floor) g.fillRect(inset + w * height(h.peak, floor), y, 2 * scale, bar)
        g.fillText(
          h.peak > floor ? h.peak.toFixed(1) : '−∞',
          c.width - note + 8 * scale,
          y + bar / 2,
        )
        g.fillStyle = muted
        g.fillText(n ? 'R' : 'L', 4 * scale, y + bar / 2)
      })
      g.fillStyle = muted
      for (let db = floor; db <= 0; db += 10)
        g.fillText(`${db}`, inset + w * height(db, floor) - 6 * scale, 2 * bar + 24 * scale)
    }
  },
}
