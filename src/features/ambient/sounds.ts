import { hall } from '../music/sound.ts'

/**
 * Sounds to read by, made as they play rather than recorded: nothing is downloaded, and parts that
 * repeat at lengths of their own never come together the same way twice.
 */

/** Steps a second in the slow curves that loudness and pitch follow. */
const STEPS = 400
const BUFFER_RATE = 8000

const between = (a: number, b: number) => a + Math.random() * (b - a)

/** Makes the parts of one sound, and remembers what to stop. */
export class Kit {
  readonly ctx: BaseAudioContext
  private readonly sources: AudioScheduledSourceNode[] = []
  private static readonly made = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>()

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx
  }

  stop() {
    for (const s of this.sources) s.stop()
  }

  /** Buffers are costly to make and the same for every use. */
  private kept(name: string, make: () => AudioBuffer) {
    const all = Kit.made.get(this.ctx) ?? new Map<string, AudioBuffer>()
    Kit.made.set(this.ctx, all)
    const found = all.get(name) ?? make()
    all.set(name, found)
    return found
  }

  private loop(buffer: AudioBuffer, playbackRate = 1) {
    const source = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate, loop: true })
    source.start(0, Math.random() * buffer.duration)
    this.sources.push(source)
    return source
  }

  noise(color: 'white' | 'pink' | 'brown') {
    return this.loop(
      this.kept(color, () => {
        const { sampleRate } = this.ctx
        const length = sampleRate * 10
        const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate })
        for (const side of [0, 1]) buffer.copyToChannel(NOISE[color](length), side)
        return buffer
      }),
    )
  }

  /** Many short sounds strewn over some seconds, each side its own; `add` puts one in. */
  strewn(
    name: string,
    seconds: number,
    perSecond: number,
    add: (put: (i: number, value: number) => void, rate: number) => void,
  ) {
    return this.loop(
      this.kept(name, () => {
        const { sampleRate } = this.ctx
        const length = Math.round(sampleRate * seconds)
        const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate })
        const sides = [buffer.getChannelData(0), buffer.getChannelData(1)]
        for (let n = 0; n < seconds * perSecond; n++) {
          const at = Math.floor(Math.random() * length)
          const right = Math.random()
          add((i, value) => {
            // What runs over the end goes on at the beginning, so the join can't be heard.
            const j = (at + i) % length
            sides[0][j] += value * Math.sqrt(1 - right)
            sides[1][j] += value * Math.sqrt(right)
          }, sampleRate)
        }
        return buffer
      }),
    )
  }

  gain(gain = 1) {
    return new GainNode(this.ctx, { gain })
  }

  filter(type: BiquadFilterType, frequency: number, Q = 0.7) {
    return new BiquadFilterNode(this.ctx, { type, frequency, Q })
  }

  pan(pan: number) {
    return new StereoPannerNode(this.ctx, { pan })
  }

  room() {
    return new ConvolverNode(this.ctx, { buffer: this.kept('room', () => hall(this.ctx)) })
  }

  tone(frequency: number, type: OscillatorType = 'sine', detune = 0) {
    const source = new OscillatorNode(this.ctx, { frequency, type, detune })
    source.start()
    this.sources.push(source)
    return source
  }

  /** Has something follow a curve, over and over: `value` at each moment of so many seconds. */
  follow(param: AudioParam, seconds: number, value: (t: number) => number) {
    const length = Math.round(seconds * STEPS)
    const buffer = new AudioBuffer({ length, sampleRate: BUFFER_RATE })
    buffer.copyToChannel(
      Float32Array.from({ length }, (_, i) => value(i / STEPS)),
      0,
    )
    param.value = 0
    this.loop(buffer, STEPS / BUFFER_RATE).connect(param)
  }

  /** Has something wander between two values, changing its mind every so many seconds. */
  wander(param: AudioParam, low: number, high: number, every: number) {
    const turns = Array.from({ length: 11 }, () => between(low, high))
    this.follow(param, turns.length * every, (t) => wandering(turns, t / every))
  }
}

/** Smoothly from one value to the next, and from the last to the first. */
export function wandering(values: readonly number[], at: number): number {
  const i = Math.floor(at)
  const a = values[i % values.length]
  const b = values[(i + 1) % values.length]
  return a + ((b - a) * (1 - Math.cos(Math.PI * (at - i)))) / 2
}

/** Joins the end to the beginning: what comes after `length` is faded into the start. */
export function seamless(all: Float32Array, length: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(all.subarray(0, length))
  const over = all.length - length
  for (let i = 0; i < over; i++) {
    const t = i / over
    out[i] = all[i] * Math.sqrt(t) + all[length + i] * Math.sqrt(1 - t)
  }
  return out
}

const white = () => Math.random() * 2 - 1

/** One channel of each, about as loud as the others. */
export const NOISE: Record<
  'white' | 'pink' | 'brown',
  (length: number) => Float32Array<ArrayBuffer>
> = {
  white: (length) => Float32Array.from({ length }, () => white() * 0.35),
  // Paul Kellet's filter: as loud in every octave.
  pink: (length) => {
    const b = [0, 0, 0]
    const all = Float32Array.from({ length: length + 4000 }, () => {
      const w = white()
      b[0] = 0.99765 * b[0] + w * 0.099046
      b[1] = 0.963 * b[1] + w * 0.2965164
      b[2] = 0.57 * b[2] + w * 1.0526913
      return (b[0] + b[1] + b[2] + w * 0.1848) * 0.11
    })
    return seamless(all, length)
  },
  brown: (length) => {
    let last = 0
    const all = Float32Array.from({ length: length + 4000 }, () => {
      last = (last + white() * 0.02) / 1.002
      return last * 1.1
    })
    return seamless(all, length)
  },
}

/** A wave coming in and drawing back: up quickly, down slowly; `p` from 0 to 1. */
const swell = (p: number) =>
  p < 0.35 ? Math.sin((p / 0.35) * (Math.PI / 2)) ** 2 : (1 - (p - 0.35) / 0.65) ** 2

type Make = (k: Kit, out: AudioNode) => void

const rain: Make = (k, out) => {
  const falling = k.gain()
  k.wander(falling.gain, 0.7, 1, 4)
  k.noise('pink')
    .connect(k.filter('highpass', 500))
    .connect(k.filter('lowpass', 7500))
    .connect(falling)
    .connect(out)
  k.strewn('drops', 9, 110, (put, rate) => {
    const pitch = between(1400, 5500)
    const fade = between(0.0015, 0.006) * rate
    const loud = Math.random() ** 3 * 0.5
    for (let i = 0; i < fade * 6; i++)
      put(i, Math.sin((2 * Math.PI * pitch * i) / rate) * Math.exp(-i / fade) * loud)
  })
    .connect(k.gain(0.7))
    .connect(out)
}

const thunder: Make = (k, out) => {
  rain(k, out)
  const rolls = [6, 31, 58, 74].map((at) => ({ at, loud: between(0.4, 1), long: between(3, 6) }))
  const grumble = Array.from({ length: 97 * 5 }, () => between(0.35, 1))
  const gain = k.gain()
  k.follow(gain.gain, 97, (t) =>
    rolls.reduce((sum, { at, loud, long }) => {
      const since = t - at
      if (since < 0) return sum
      return (
        sum + loud * Math.min(1, since / 0.25) * Math.exp(-since / long) * wandering(grumble, t * 5)
      )
    }, 0),
  )
  k.noise('brown').connect(k.filter('lowpass', 420)).connect(gain).connect(k.gain(3.2)).connect(out)
}

const wind: Make = (k, out) => {
  for (const side of [-0.6, 0.6]) {
    const gusts = k.gain()
    k.wander(gusts.gain, 0.25, 1, 3.7)
    const moan = k.filter('bandpass', 400, 0.9)
    k.wander(moan.frequency, 220, 800, 5.3)
    k.noise('pink').connect(moan).connect(gusts).connect(k.pan(side)).connect(out)
    const whistle = k.filter('bandpass', 900, 9)
    k.wander(whistle.frequency, 600, 1300, 4.1)
    k.noise('pink').connect(whistle).connect(k.gain(0.5)).connect(gusts)
  }
}

const waves: Make = (k, out) => {
  k.noise('brown').connect(k.filter('lowpass', 300)).connect(k.gain(0.25)).connect(out)
  for (const [seconds, side] of [
    [11, -0.35],
    [13.7, 0.35],
  ]) {
    const pan = k.pan(side)
    pan.connect(out)
    const body = k.gain()
    k.follow(body.gain, seconds, (t) => 0.08 + swell(t / seconds))
    k.noise('pink').connect(k.filter('lowpass', 900)).connect(body).connect(pan)
    // The foam hisses as the wave breaks, a little after it is at its highest.
    const foam = k.gain()
    k.follow(foam.gain, seconds, (t) => 0.3 * swell(Math.max(0, t / seconds - 0.12) / 0.88) ** 2)
    k.noise('white')
      .connect(k.filter('highpass', 1800))
      .connect(k.filter('lowpass', 8000))
      .connect(foam)
      .connect(pan)
  }
}

const stream: Make = (k, out) => {
  const rush = k.gain()
  k.wander(rush.gain, 0.25, 0.45, 2.3)
  k.noise('pink')
    .connect(k.filter('bandpass', 1100, 0.5))
    .connect(rush)
    .connect(out)
  k.strewn('bubbles', 12, 75, (put, rate) => {
    const pitch = between(380, 1700)
    const fade = between(0.008, 0.035) * rate
    const loud = Math.random() ** 2 * 0.16
    let phase = 0
    for (let i = 0; i < fade * 5; i++) {
      // A bubble's note rises as it closes.
      phase += (2 * Math.PI * pitch * (1 + (0.25 * i) / fade / 5)) / rate
      put(i, Math.sin(phase) * Math.min(1, i / 60) * Math.exp(-i / fade) * loud)
    }
  }).connect(out)
}

const fire: Make = (k, out) => {
  const roar = k.gain()
  k.wander(roar.gain, 0.45, 1, 0.45)
  k.noise('brown').connect(k.filter('lowpass', 380)).connect(roar).connect(out)
  k.noise('pink').connect(k.filter('highpass', 1500)).connect(k.gain(0.06)).connect(out)
  k.strewn('crackle', 17, 13, (put, rate) => {
    const loud = Math.random() ** 4 * 1.3 + 0.04
    const fade = between(0.0006, 0.005) * rate
    for (let i = 0; i < fade * 6; i++) put(i, white() * Math.exp(-i / fade) * loud)
  })
    .connect(k.filter('bandpass', 2300, 0.4))
    .connect(out)
}

const night: Make = (k, out) => {
  k.noise('pink').connect(k.filter('lowpass', 500)).connect(k.gain(0.3)).connect(out)
  for (const { pitch, every, side, loud } of [
    { pitch: 4150, every: 0.83, side: -0.7, loud: 0.1 },
    { pitch: 4480, every: 1.07, side: 0.6, loud: 0.075 },
    { pitch: 3720, every: 1.61, side: 0.15, loud: 0.05 },
  ]) {
    const chirp = k.gain()
    // Three quick rubs of the wings, now and then left out.
    const sings = Array.from({ length: 13 }, () => (Math.random() < 0.85 ? between(0.6, 1) : 0))
    k.follow(chirp.gain, every * sings.length, (t) => {
      const i = Math.floor(t / every) % sings.length
      const since = t - i * every
      const rub = (since % 0.045) / 0.03
      return since < 0.135 && rub < 1 ? sings[i] * loud * Math.sin(Math.PI * rub) ** 2 : 0
    })
    k.tone(pitch).connect(chirp).connect(k.pan(side)).connect(out)
  }
}

/** Notes that each come round in their own time, heard mostly as they sound in a large room. */
const notes = (
  k: Kit,
  out: AudioNode,
  played: { pitch: number; seconds: number }[],
  voice: (pitch: number) => AudioNode,
  shape: (t: number) => number,
  dry: number,
) => {
  const room = k.room()
  room.connect(k.gain(1)).connect(out)
  const near = k.gain(dry)
  near.connect(out)
  played.forEach(({ pitch, seconds }, i) => {
    const gain = k.gain()
    k.follow(gain.gain, seconds, shape)
    const pan = k.pan(((i * 0.618) % 1) * 1.2 - 0.6)
    voice(pitch).connect(gain).connect(pan)
    pan.connect(near)
    pan.connect(room)
  })
}

const pad: Make = (k, out) =>
  notes(
    k,
    out,
    [
      [73.42, 19.7],
      [110, 23.3],
      [146.83, 17.9],
      [220, 21.1],
      [293.66, 27.7],
      [329.63, 31.3],
      [440, 37.9],
    ].map(([pitch, seconds]) => ({ pitch, seconds })),
    (pitch) => {
      const soft = k.filter('lowpass', Math.max(500, pitch * 2.2))
      for (const detune of [-4, 4]) k.tone(pitch, 'triangle', detune).connect(soft)
      return soft
    },
    (t) => (t < 14 ? 0.16 * Math.sin((Math.PI * t) / 14) ** 2 : 0),
    0.5,
  )

const bells: Make = (k, out) =>
  notes(
    k,
    out,
    [
      [293.66, 13.3],
      [440, 11.9],
      [493.88, 19.1],
      [587.33, 17.3],
      [739.99, 23.9],
      [880, 29.3],
    ].map(([pitch, seconds]) => ({ pitch, seconds })),
    (pitch) => {
      const all = k.gain()
      for (const [times, loud] of [
        [1, 1],
        [2, 0.25],
        [3.01, 0.08],
      ])
        k.tone(pitch * times)
          .connect(k.gain(loud))
          .connect(all)
      return all
    },
    (t) => 0.2 * Math.min(1, t / 0.03) * Math.exp(-t / 1.9),
    0.35,
  )

const drone: Make = (k, out) => {
  const dark = k.filter('lowpass', 250, 1)
  k.wander(dark.frequency, 130, 480, 9)
  for (const [pitch, loud] of [
    [55, 0.5],
    [82.41, 0.3],
    [110, 0.25],
    [164.81, 0.1],
  ]) {
    const breath = k.gain()
    k.wander(breath.gain, loud * 0.4, loud, 7 + pitch / 40)
    for (const detune of [-5, 3]) k.tone(pitch, 'sawtooth', detune).connect(breath)
    breath.connect(dark)
  }
  dark.connect(out)
  dark.connect(k.room()).connect(k.gain(0.6)).connect(out)
}

const plain =
  (color: 'white' | 'pink' | 'brown'): Make =>
  (k, out) =>
    void k.noise(color).connect(out)

/** `trim` brings each to about the same loudness. */
export const SOUNDS = {
  rain: { label: 'Rain', kind: 'nature', make: rain, trim: 0.5 },
  thunder: { label: 'Thunderstorm', kind: 'nature', make: thunder, trim: 0.5 },
  wind: { label: 'Wind', kind: 'nature', make: wind, trim: 1 },
  waves: { label: 'Waves', kind: 'nature', make: waves, trim: 0.7 },
  stream: { label: 'Stream', kind: 'nature', make: stream, trim: 1.4 },
  fire: { label: 'Fire', kind: 'nature', make: fire, trim: 1 },
  night: { label: 'Crickets', kind: 'nature', make: night, trim: 1.1 },
  pad: { label: 'Slow chords', kind: 'music', make: pad, trim: 0.85 },
  bells: { label: 'Soft bells', kind: 'music', make: bells, trim: 1.8 },
  drone: { label: 'Deep drone', kind: 'music', make: drone, trim: 0.2 },
  brown: { label: 'Brown noise', kind: 'noise', make: plain('brown'), trim: 0.75 },
  pink: { label: 'Pink noise', kind: 'noise', make: plain('pink'), trim: 0.37 },
  white: { label: 'White noise', kind: 'noise', make: plain('white'), trim: 0.22 },
} satisfies Record<string, { label: string; kind: string; make: Make; trim: number }>

export type SoundId = keyof typeof SOUNDS
export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[]
