import type { Scopes } from './sound.ts'
import { height, levelAt, makeBeat, slices } from './spectrum.ts'

/** Makes what draws one frame, `now` in milliseconds. */
export type Painter = (c: HTMLCanvasElement, scopes: Scopes) => (now: number) => void

export const color = (c: HTMLCanvasElement, name: string) =>
  getComputedStyle(c).getPropertyValue(name).trim()

const TURN = Math.PI * 2

/** A color as red, green and blue, each from 0 to 1. */
function rgb(css: string): [number, number, number] {
  const g = document.createElement('canvas').getContext('2d')!
  g.fillStyle = css
  g.fillRect(0, 0, 1, 1)
  const [r, green, b] = g.getImageData(0, 0, 1, 1).data
  return [r / 255, green / 255, b / 255]
}

function hsl([r, g, b]: [number, number, number]) {
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)]
  const [l, d] = [(most + least) / 2, most - least]
  if (!d) return { h: 0, s: 0, l: l * 100 }
  const h = most === r ? (g - b) / d : most === g ? 2 + (b - r) / d : 4 + (r - g) / d
  return { h: h * 60, s: (d / (1 - Math.abs(2 * l - 1))) * 100, l: l * 100 }
}

/** Neighbours of the theme's accent, from -1 to 1. A theme without color stays without. */
function shades(c: HTMLCanvasElement) {
  const { h, s, l } = hsl(rgb(color(c, '--accent')))
  return (at: number) => `hsl(${h + at * 70} ${s}% ${l}%)`
}

const seconds = () => {
  let last = 0
  return (now: number) => {
    const passed = Math.min(0.1, (now - last) / 1000)
    last = now
    return passed
  }
}

const mean = (all: number[]) => all.reduce((a, b) => a + b, 0) / all.length

/** Rays for low to high down both sides of a disc that swells with the drums. */
export const sun: Painter = (c, { both, left }) => {
  const g = c.getContext('2d')!
  const levels = new Float32Array(both.frequencyBinCount)
  const wave = new Float32Array(left.fftSize)
  const shade = shades(c)
  const [time, beat] = [seconds(), makeBeat()]
  const count = 80
  let rays: number[] = Array(count).fill(0)
  let turned = 0
  return (now) => {
    const passed = time(now)
    both.getFloatFrequencyData(levels)
    left.getFloatTimeDomainData(wave)
    const heights = slices(levels, both.context.sampleRate, count).map((v) => height(v))
    rays = rays.map((r, i) => Math.max(heights[i], r - passed * 1.2))
    const kick = beat(mean(rays.slice(0, 14)), passed)
    turned += passed * 0.06
    const size = Math.min(c.width, c.height) / 2
    const inner = size * (0.36 + 0.06 * kick)
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, c.width, c.height)
    g.translate(c.width / 2, c.height / 2)
    g.rotate(turned)
    g.lineCap = 'round'
    g.lineWidth = Math.max(1, ((inner * Math.PI) / count) * 0.6)
    rays.forEach((r, i) => {
      g.strokeStyle = shade((i / count) * 2 - 1)
      const [from, to] = [inner * 1.08, inner * 1.08 + (size * 0.97 - inner * 1.08) * r ** 1.15]
      for (const side of [1, -1]) {
        const a = side * ((i + 0.5) / count) * Math.PI
        g.beginPath()
        g.moveTo(Math.sin(a) * from, -Math.cos(a) * from)
        g.lineTo(Math.sin(a) * to, -Math.cos(a) * to)
        g.stroke()
      }
    })
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, inner)
    glow.addColorStop(0, shade(-0.6))
    glow.addColorStop(1, 'transparent')
    g.fillStyle = glow
    g.globalAlpha = 0.25 + 0.6 * kick
    g.beginPath()
    g.arc(0, 0, inner, 0, TURN)
    g.fill()
    g.globalAlpha = 1
    // The wave itself, closed into a ring: its end fades into its beginning.
    g.strokeStyle = shade(0)
    g.lineWidth = 1.5 * window.devicePixelRatio
    g.beginPath()
    const [points, blend] = [512, 96]
    for (let i = 0; i < points; i++) {
      const mix = Math.max(0, (i - (points - blend)) / blend)
      const v = wave[blend + i] * (1 - mix) + (mix && wave[blend + i - points] * mix)
      const a = (i / points) * TURN
      const r = inner * (0.72 + 0.22 * v)
      g.lineTo(Math.sin(a) * r, -Math.cos(a) * r)
    }
    g.closePath()
    g.stroke()
  }
}

const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']

/** Every octave is one turn outwards, so a note is always in the same direction. */
export const spiral: Painter = (c, { both }) => {
  const g = c.getContext('2d')!
  const levels = new Float32Array(both.frequencyBinCount)
  const shade = shades(c)
  const [muted, line] = [color(c, '--muted'), color(c, '--border')]
  const time = seconds()
  const [turns, steps] = [7, 72]
  const lowest = 65.406
  const pitches = Array.from({ length: turns * steps }, (_, i) => lowest * 2 ** (i / steps))
  let shown: number[] = pitches.map(() => 0)
  return (now) => {
    const passed = time(now)
    both.getFloatFrequencyData(levels)
    const all = pitches.map((f) => Math.max(-90, levelAt(levels, both.context.sampleRate, f)))
    // A note stands out from what's around it, however quiet high notes are beside the bass.
    const reach = steps / 2
    let sum = 0
    for (let i = 0; i < reach; i++) sum += all[i]
    shown = shown.map((s, i) => {
      if (i + reach < all.length) sum += all[i + reach]
      if (i > reach) sum -= all[i - reach - 1]
      const around = Math.min(all.length - 1, i + reach) - Math.max(0, i - reach) + 1
      const above = (all[i] - sum / around - 3) / 22
      const level = Math.min(1, Math.max(0, above)) * Math.min(1, height(all[i]) * 2)
      return Math.max(level, s - passed * 1.5)
    })
    const scale = window.devicePixelRatio
    const size = Math.min(c.width, c.height) / 2
    const outer = size - 16 * scale
    const at = (i: number) => {
      const r = outer * (0.1 + 0.86 * (i / (turns * steps)))
      const a = (i / steps) * TURN
      return [Math.sin(a) * r, -Math.cos(a) * r] as const
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, c.width, c.height)
    g.translate(c.width / 2, c.height / 2)
    g.lineCap = 'round'
    g.strokeStyle = line
    g.lineWidth = scale
    g.beginPath()
    for (let i = 0; i <= turns * steps; i++) g.lineTo(...at(i))
    g.stroke()
    const thick = (outer * 0.86) / turns
    shown.forEach((v, i) => {
      if (v < 0.05) return
      // Each note has a color of its own.
      g.strokeStyle = shade(((i % steps) / steps) * 2 - 1)
      g.globalAlpha = Math.min(1, 0.15 + v * 1.4)
      g.lineWidth = scale + thick * 0.9 * v
      g.beginPath()
      g.moveTo(...at(i))
      g.lineTo(...at(i + 1))
      g.stroke()
    })
    g.globalAlpha = 1
    g.fillStyle = muted
    g.font = `${10 * scale}px sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    NOTES.forEach((n, i) => {
      const a = (i / 12) * TURN
      const r = outer + 8 * scale
      g.fillText(n, Math.sin(a) * r, -Math.cos(a) * r)
    })
  }
}

/** The spectrum as a ridge, with the last few seconds as a range receding behind it. */
export const mountains: Painter = (c, { both }) => {
  const g = c.getContext('2d')!
  const levels = new Float32Array(both.frequencyBinCount)
  const shade = shades(c)
  const ground = color(c, '--bg')
  const [rows, count, every] = [36, 110, 80]
  const range: number[][] = []
  let last = 0
  return (now) => {
    if (now - last >= every || !range.length) {
      last = now
      both.getFloatFrequencyData(levels)
      const row = slices(levels, both.context.sampleRate, count).map((v) => height(v) ** 1.7)
      // Rounded off, and level at the edges.
      range.unshift(
        row.map((v, i) => {
          const near = (row[i - 1] ?? v) + 2 * v + (row[i + 1] ?? v)
          return (near / 4) * Math.min(1, i / 6, (count - 1 - i) / 6)
        }),
      )
      range.length = Math.min(range.length, rows)
    }
    const part = Math.min(1, (now - last) / every)
    const [w, h] = [c.width, c.height]
    g.clearRect(0, 0, w, h)
    g.lineJoin = 'round'
    for (let n = range.length - 1; n >= 0; n--) {
      const depth = (n + part) / rows
      const near = 1 / (1 + 1.6 * depth)
      const wide = w * 0.96 * near
      const base = h * (0.34 + 0.62 * ((near - 1 / 2.6) / (1 - 1 / 2.6)))
      const tall = h * 0.75 * near
      g.beginPath()
      range[n].forEach((v, i) =>
        g.lineTo((w - wide) / 2 + (i / (count - 1)) * wide, base - v * tall),
      )
      // Each ridge hides what's behind it.
      g.globalAlpha = 1
      g.fillStyle = ground
      g.fill()
      g.globalAlpha = Math.max(0, 1 - depth) ** 1.2
      g.strokeStyle = shade(depth * 1.6 - 0.4)
      g.lineWidth = 1.6 * window.devicePixelRatio * near
      g.stroke()
    }
    g.globalAlpha = 1
  }
}

/** Left against right: an upright line is mono, a cloud is wide stereo. */
export const stereo: Painter = (c, { left, right }) => {
  const g = c.getContext('2d')!
  const [l, r] = [new Float32Array(left.fftSize), new Float32Array(right.fftSize)]
  const shade = shades(c)
  const [muted, line] = [color(c, '--muted'), color(c, '--border')]
  const time = seconds()
  const trails: Path2D[] = []
  let loudest = 0.2
  return (now) => {
    const passed = time(now)
    left.getFloatTimeDomainData(l)
    right.getFloatTimeDomainData(r)
    let most = 0.02
    for (let i = 0; i < l.length; i++) most = Math.max(most, Math.abs(l[i]), Math.abs(r[i]))
    // Quiet music fills the picture as well.
    loudest = most > loudest ? most : loudest + (most - loudest) * passed * 0.5
    const scale = window.devicePixelRatio
    const size = Math.min(c.width, c.height) / 2 - 14 * scale
    const path = new Path2D()
    for (let i = 0; i < l.length; i += 2) {
      const x = ((r[i] - l[i]) / 2 / loudest) * size
      const y = (-(l[i] + r[i]) / 2 / loudest) * size
      path.lineTo(x, y)
    }
    trails.unshift(path)
    trails.length = Math.min(trails.length, 7)
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, c.width, c.height)
    g.translate(c.width / 2, c.height / 2)
    g.strokeStyle = line
    g.lineWidth = scale
    g.beginPath()
    g.moveTo(0, -size)
    g.lineTo(size, 0)
    g.lineTo(0, size)
    g.lineTo(-size, 0)
    g.closePath()
    g.moveTo(-size / 2, -size / 2)
    g.lineTo(size / 2, size / 2)
    g.moveTo(size / 2, -size / 2)
    g.lineTo(-size / 2, size / 2)
    g.stroke()
    g.lineWidth = scale
    for (let n = trails.length - 1; n >= 0; n--) {
      g.globalAlpha = 0.5 * (1 - n / 7) ** 1.5
      g.strokeStyle = shade(n / 7)
      g.stroke(trails[n])
    }
    g.globalAlpha = 1
    g.fillStyle = muted
    g.font = `${11 * scale}px sans-serif`
    g.textAlign = 'center'
    g.fillText('L', -size / 2 - 10 * scale, -size / 2 - 4 * scale)
    g.fillText('R', size / 2 + 10 * scale, -size / 2 - 4 * scale)
  }
}

const CORNERS = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0, 1);
}`

/** One step: the last picture, turned, drawn in and faded, with the wave laid over it. */
const STEP = `#version 300 es
precision highp float;
uniform sampler2D past, wave;
uniform vec2 size;
uniform float time, passed, beat, bass, treble;
out vec4 result;

float waveAt(float a) {
  // There and back again, so the ring closes.
  float x = abs(a / 3.14159265) * 240.0 + 8.0;
  float sum = 0.0, all = 0.0;
  for (int k = -7; k <= 7; k++) {
    float at = floor(x) + float(k);
    float w = max(0.0, 1.0 - abs(at - x) / 7.0);
    sum += w * texelFetch(wave, ivec2(at, 0), 0).r;
    all += w;
  }
  return sum / all;
}

void main() {
  float least = min(size.x, size.y);
  vec2 p = (gl_FragCoord.xy - size * 0.5) / least * 2.0;
  float r = length(p);
  // Where this point was a moment ago.
  float turn = passed * (0.35 * sin(time * 0.13) + 0.9 * sin(time * 0.21 + r * 2.5));
  float zoom = 1.0 - passed * (0.35 + 0.9 * beat);
  vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p * zoom;
  q += passed * 0.12 * vec2(sin(p.y * 4.0 + time), cos(p.x * 4.0 - time * 0.8));
  vec2 uv = q * least / size * 0.5 + 0.5;
  vec2 px = 1.0 / size;
  float soft = 0.02;
  vec3 old = texture(past, uv).rgb * (1.0 - 4.0 * soft)
    + soft * (texture(past, uv + vec2(px.x, 0)).rgb + texture(past, uv - vec2(px.x, 0)).rgb
           + texture(past, uv + vec2(0, px.y)).rgb + texture(past, uv - vec2(0, px.y)).rgb);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) old = vec3(0);
  old = max(vec3(0), old * exp(-passed * 0.9) - passed * 0.05);

  float a = atan(p.x, p.y);
  float ring = 0.3 + 0.1 * bass + 0.45 * waveAt(a);
  // Brighter and thinner by turns, which leaves strands behind and not a fog.
  float thread = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(a * 7.0 + time * 2.0), 2.0);
  float ink = (thread + beat) * smoothstep(0.012 + 0.03 * beat, 0.0, abs(r - ring));
  ink += treble * smoothstep(0.01, 0.0, abs(r - ring * 0.4));
  // Three inks, mixed on the way to the screen.
  float t = time * 0.25;
  vec3 mixed = 0.5 + 0.5 * cos(t + vec3(0.0, 2.094, 4.189) + a);
  result = vec4(max(old, ink * mixed), 1);
}`

const SHOW = `#version 300 es
precision highp float;
uniform sampler2D past;
uniform vec2 size;
uniform float folds, time;
uniform vec3 ground, one, two, three;
out vec4 result;

void main() {
  float least = min(size.x, size.y);
  vec2 p = (gl_FragCoord.xy - size * 0.5) / least * 2.0;
  if (folds > 0.0) {
    float wedge = 3.14159265 / folds;
    float a = atan(p.x, p.y) + time * 0.05;
    a = abs(mod(a, 2.0 * wedge) - wedge);
    // Off centre, so that the wedge has more than rings in it.
    p = length(p) * 0.6 * vec2(sin(a), cos(a)) + 0.28 * vec2(sin(time * 0.07), cos(time * 0.09));
  }
  vec3 ink = texture(past, p * least / size * 0.5 + 0.5).rgb;
  float all = ink.r + ink.g + ink.b;
  vec3 tint = (one * ink.r + two * ink.g + three * ink.b) / max(all, 0.001);
  result = vec4(mix(ground, tint, 1.0 - exp(-all * 1.6)), 1);
}`

/** What the waves leave behind, drawn out and stirred; with folds, seen in mirrors. */
const flow =
  (folds: number): Painter =>
  (c, { both, left }) => {
    const gl = c.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
    })
    if (!gl) throw new Error('No WebGL')
    const program = (code: string) => {
      const p = gl.createProgram()
      for (const [type, text] of [
        [gl.VERTEX_SHADER, CORNERS],
        [gl.FRAGMENT_SHADER, code],
      ] as const) {
        const s = gl.createShader(type)!
        gl.shaderSource(s, text)
        gl.compileShader(s)
        gl.attachShader(p, s)
      }
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(p) ?? 'The shader failed')
      return { p, at: (name: string) => gl.getUniformLocation(p, name) }
    }
    const [step, show] = [program(STEP), program(SHOW)]
    // 16-bit keeps slow fades smooth and lets them finish.
    const deep = gl.getExtension('EXT_color_buffer_float') !== null
    const texture = (filter: number) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, side, gl.MIRRORED_REPEAT)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
      return t
    }
    const waves = texture(gl.NEAREST)
    let pages = [0, 1].map(() => ({ image: texture(gl.LINEAR), frame: gl.createFramebuffer() }))
    let [w, h] = [0, 0]
    const fit = () => {
      // Soft pictures don't need every pixel of a large screen.
      const less = Math.min(1, 1100 / Math.max(c.width, c.height))
      const [nw, nh] = [c.width, c.height].map((n) => Math.max(1, Math.round(n * less)))
      if (nw === w && nh === h) return
      ;[w, h] = [nw, nh]
      for (const { image, frame } of pages) {
        gl.bindTexture(gl.TEXTURE_2D, image)
        if (deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0)
      }
    }
    const levels = new Float32Array(both.frequencyBinCount)
    const wave = new Float32Array(left.fftSize)
    const shade = shades(c)
    const colors = [-0.9, 0, 0.9].map((n) => rgb(shade(n)))
    const ground = rgb(color(c, '--bg'))
    const [time, beat] = [seconds(), makeBeat()]
    let clock = Math.random() * 60
    let drawn = 0
    return (now) => {
      // Each step softens the picture a little, so a fast screen mustn't take more of them.
      if (now - drawn < 14) return
      drawn = now
      const passed = time(now)
      clock += passed
      fit()
      both.getFloatFrequencyData(levels)
      left.getFloatTimeDomainData(wave)
      const heights = slices(levels, both.context.sampleRate, 48).map((v) => height(v))
      const bass = mean(heights.slice(0, 9))

      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, waves)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 512, 1, 0, gl.RED, gl.FLOAT, wave.subarray(0, 512))
      gl.activeTexture(gl.TEXTURE0)

      const [from, to] = pages
      gl.useProgram(step.p)
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame)
      gl.bindTexture(gl.TEXTURE_2D, from.image)
      gl.viewport(0, 0, w, h)
      gl.uniform1i(step.at('wave'), 1)
      gl.uniform2f(step.at('size'), w, h)
      const values = {
        time: clock,
        passed,
        beat: beat(bass, passed),
        bass,
        treble: mean(heights.slice(32)),
      }
      for (const [name, v] of Object.entries(values)) gl.uniform1f(step.at(name), v)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      gl.useProgram(show.p)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(gl.TEXTURE_2D, to.image)
      gl.viewport(0, 0, c.width, c.height)
      gl.uniform2f(show.at('size'), c.width, c.height)
      gl.uniform1f(show.at('folds'), folds)
      gl.uniform1f(show.at('time'), clock)
      gl.uniform3fv(show.at('ground'), ground)
      ;['one', 'two', 'three'].forEach((n, i) => gl.uniform3fv(show.at(n), colors[i]))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      pages = [to, from]
    }
  }

export const vortex = flow(0)
export const kaleidoscope = flow(6)
