import { useSyncExternalStore } from 'react'
import { isTouch } from '../../ui/touch.ts'
import { BANDS, clamp, filterGains, FLAT, isFlat, MOST, Q } from './equalizer.ts'

/** What's done to the music on its way out. */
export interface SoundSettings {
  /** Off leaves the music as it is, without losing what's set. */
  on: boolean
  /** One value in dB for each of the equalizer's bands. */
  bands: number[]
  /** In dB, before anything else. */
  preamp: number
  /** Holds down peaks that the effects have made too loud, which would otherwise crackle. */
  limiter: boolean
  /** Brings loud and quiet closer together. */
  even: boolean
  /** In percent: 0 is mono, 100 as recorded, 200 the widest. */
  width: number
  /** In percent: how much each ear hears of the other side, as from loudspeakers. */
  crossfeed: number
  /** In percent. */
  reverb: number
  speed: number
  /** Whether another speed leaves the pitch alone. */
  keepPitch: boolean
  presets: { name: string; bands: number[] }[]
}

export const AS_RECORDED: SoundSettings = {
  on: true,
  bands: FLAT,
  preamp: 0,
  limiter: true,
  even: false,
  width: 100,
  crossfeed: 0,
  reverb: 0,
  speed: 1,
  keepPitch: true,
  presets: [],
}

const isBands = (v: unknown): v is number[] =>
  Array.isArray(v) &&
  v.length === BANDS.length &&
  v.every((b) => typeof b === 'number' && Math.abs(b) <= MOST)

/** What was stored, with anything missing or odd as recorded. */
export function readSettings(text: string | null): SoundSettings {
  let stored: Partial<Record<keyof SoundSettings, unknown>>
  try {
    stored = (JSON.parse(text ?? '{}') ?? {}) as typeof stored
  } catch {
    return AS_RECORDED
  }
  const flag = (k: 'on' | 'limiter' | 'even' | 'keepPitch') =>
    typeof stored[k] === 'boolean' ? stored[k] : AS_RECORDED[k]
  const number = (
    k: 'preamp' | 'width' | 'crossfeed' | 'reverb' | 'speed',
    a: number,
    b: number,
  ) => (typeof stored[k] === 'number' ? clamp(stored[k], a, b) : AS_RECORDED[k])
  return {
    on: flag('on'),
    bands: isBands(stored.bands) ? stored.bands : FLAT,
    preamp: number('preamp', -MOST, MOST),
    limiter: flag('limiter'),
    even: flag('even'),
    width: number('width', 0, 200),
    crossfeed: number('crossfeed', 0, 100),
    reverb: number('reverb', 0, 100),
    speed: number('speed', 0.5, 2),
    keepPitch: flag('keepPitch'),
    presets: Array.isArray(stored.presets)
      ? (stored.presets as { name?: unknown; bands?: unknown }[]).flatMap((p) =>
          typeof p?.name === 'string' && isBands(p.bands) ? [{ name: p.name, bands: p.bands }] : [],
        )
      : [],
  }
}

/** Whether anything set changes the sound itself; speed is the browser's own doing. */
export const changesSound = (s: SoundSettings) =>
  s.on &&
  (!isFlat(s.bands) ||
    s.preamp !== 0 ||
    s.even ||
    s.width !== 100 ||
    s.crossfeed > 0 ||
    s.reverb > 0)

const gainOf = (db: number) => 10 ** (db / 20)

const LIMIT = -1.5
/** Browsers make up for what a compressor takes away; a limiter has to give that back. */
const LIMITER_MAKEUP = 0.6 * (-LIMIT * (1 - 1 / 20))

interface Stage {
  in: AudioNode
  out: AudioNode
}

/** The effects, each a stage that is only wired in while it does something. */
export function makeEffects(ctx: BaseAudioContext) {
  const gain = (value = 1) => new GainNode(ctx, { gain: value })
  /** One song after another may be mono or stereo; from here on it's always two channels. */
  const preamp = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' })
  const filters = BANDS.map(
    (f) =>
      new BiquadFilterNode(ctx, {
        type: 'peaking',
        frequency: Math.min(f, ctx.sampleRate / 2),
        Q,
      }),
  )
  filters.reduce<AudioNode>((from, f) => from.connect(f), preamp)

  /** Left and right, each made of some of both. */
  const sides = () => {
    const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
    const merge = new ChannelMergerNode(ctx, { numberOfInputs: 2 })
    return { split, merge }
  }

  const wide = sides()
  const same = [gain(), gain()]
  const other = [gain(0), gain(0)]
  for (const side of [0, 1]) {
    wide.split.connect(same[side], side).connect(wide.merge, 0, side)
    wide.split.connect(other[side], side).connect(wide.merge, 0, 1 - side)
  }

  // What reaches the far ear is late and dull, and the near side gives up as much bass.
  const feed = sides()
  const near = [0, 1].map(() => new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 700 }))
  const far = [gain(0), gain(0)]
  for (const side of [0, 1]) {
    feed.split.connect(near[side], side).connect(feed.merge, 0, side)
    feed.split
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 700, Q: 0 }), side)
      .connect(new DelayNode(ctx, { delayTime: 0.0003, maxDelayTime: 0.01 }))
      .connect(far[side])
      .connect(feed.merge, 0, 1 - side)
  }

  const room = { in: gain(), out: gain(), dry: gain(), wet: gain(0) }
  let echo: ConvolverNode | undefined
  room.in.connect(room.dry).connect(room.out)

  const even = new DynamicsCompressorNode(ctx, {
    threshold: -30,
    knee: 20,
    ratio: 4,
    attack: 0.02,
    release: 0.4,
  })
  const limiter = new DynamicsCompressorNode(ctx, {
    threshold: LIMIT,
    knee: 0,
    ratio: 20,
    attack: 0.001,
    release: 0.1,
  })
  const limited = gain(gainOf(-LIMITER_MAKEUP))
  limiter.connect(limited)

  const slide = (param: AudioParam, value: number) =>
    // A jump would click.
    param.setTargetAtTime(value, ctx.currentTime, 0.015)

  /** Sets every effect, and says which are to be wired in, in order. */
  return (s: SoundSettings): Stage[] => {
    if (!changesSound(s)) return []
    const stages: Stage[] = []
    if (s.preamp !== 0 || !isFlat(s.bands)) {
      slide(preamp.gain, gainOf(s.preamp))
      filterGains(s.bands, ctx.sampleRate).forEach((g, i) => slide(filters[i].gain, g))
      stages.push({ in: preamp, out: filters.at(-1)! })
    }
    if (s.even) stages.push({ in: even, out: even })
    if (s.width !== 100) {
      const w = s.width / 100
      for (const side of [0, 1]) {
        slide(same[side].gain, (1 + w) / 2)
        slide(other[side].gain, (1 - w) / 2)
      }
      stages.push({ in: wide.split, out: wide.merge })
    }
    if (s.crossfeed > 0) {
      const x = 0.45 * (s.crossfeed / 100)
      for (const side of [0, 1]) {
        slide(near[side].gain, 20 * Math.log10(1 - x))
        slide(far[side].gain, x)
      }
      stages.push({ in: feed.split, out: feed.merge })
    }
    if (s.reverb > 0) {
      if (!echo) {
        echo = new ConvolverNode(ctx, { buffer: hall(ctx) })
        room.in.connect(echo).connect(room.wet).connect(room.out)
      }
      const r = s.reverb / 100
      slide(room.dry.gain, 1 - 0.5 * r)
      slide(room.wet.gain, r)
      stages.push(room)
    }
    if (s.limiter) stages.push({ in: limiter, out: limited })
    return stages
  }
}

/** The sound of a large room: noise dying away over two seconds, different in each ear. */
export function hall(ctx: BaseAudioContext): AudioBuffer {
  const seconds = 2.2
  const length = Math.round(ctx.sampleRate * seconds)
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: ctx.sampleRate })
  for (const side of [0, 1]) {
    const data = buffer.getChannelData(side)
    let dull = 0
    for (let i = 0; i < length; i++) {
      const t = i / length
      // Walls take the treble first.
      dull += (Math.random() * 2 - 1 - dull) * (0.6 - 0.5 * t)
      data[i] = dull * (1 - t) ** 2 * Math.exp(-4 * t)
    }
  }
  return buffer
}

/** What the visualizations look at: both sides together, and each alone. */
export interface Scopes {
  both: AnalyserNode
  left: AnalyserNode
  right: AnalyserNode
}

function makeMeter(ctx: AudioContext) {
  const scope = (fftSize: number) => new AnalyserNode(ctx, { fftSize, smoothingTimeConstant: 0.7 })
  const scopes: Scopes = { both: scope(8192), left: scope(2048), right: scope(2048) }
  const all = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' })
  const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 })
  all.connect(scopes.both)
  all.connect(split)
  split.connect(scopes.left, 0)
  split.connect(scopes.right, 1)
  return { in: all, scopes }
}

const STORED = 'urdr.sound'

type Capturing = HTMLAudioElement & { captureStream?: () => MediaStream }

/**
 * The way from the player to the loudspeakers. Until an effect or a visualization is wanted the
 * browser plays the files by itself; from then on they come through here.
 *
 * A phone or tablet may silence what comes through here once its screen is locked, but not a file the
 * browser plays by itself. So there only effects do that: pictures are drawn from a copy of the sound.
 */
class Sound {
  private settings = readSettings(globalThis.localStorage?.getItem(STORED) ?? null)
  private readonly listeners = new Set<() => void>()
  private audio: HTMLAudioElement | undefined
  private volume = 1
  private graph:
    | {
        ctx: AudioContext
        source: AudioNode
        /** Everything arrives here last, before the volume. */
        end: GainNode
        volume: GainNode
        effects: ReturnType<typeof makeEffects>
        wired: Stage[]
      }
    | undefined
  private context: AudioContext | undefined
  /** What the pictures are drawn from, whichever way the sound reaches it. */
  private meter: { in: GainNode; scopes: Scopes } | undefined
  private copy: { stream: MediaStream; node?: AudioNode } | undefined
  private watchers = 0
  private resting: ReturnType<typeof setTimeout> | undefined

  readonly subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => void this.listeners.delete(f)
  }
  readonly get = () => this.settings

  change(patch: Partial<SoundSettings>) {
    this.settings = { ...this.settings, ...patch }
    localStorage.setItem(STORED, JSON.stringify(this.settings))
    this.apply()
    for (const f of this.listeners) f()
  }

  /** Takes on the player's audio element, until `signal`. */
  use(audio: HTMLAudioElement, volume: number, signal?: AbortSignal) {
    this.audio = audio
    this.volume = volume
    audio.addEventListener('play', () => this.wake(), { signal })
    audio.addEventListener('pause', () => this.rest(), { signal })
    // Nothing is drawn while the page is hidden, and measuring it would only use the battery.
    document.addEventListener('visibilitychange', () => this.wake(), { signal })
    this.apply()
    if (this.watchers > 0 && !this.graph && this.makeCopy(audio)) this.measure()
  }

  /**
   * Lets go of an element that comes through here with no more need to, as it does for good: true
   * when the player should make another, which the browser can play by itself.
   */
  release(): boolean {
    const { graph, audio } = this
    if (!graph || !isTouch() || changesSound(this.settings)) return false
    // A picture that's being drawn has to be able to go on.
    if (this.watchers > 0 && !(audio as Capturing).captureStream) return false
    graph.source.disconnect()
    graph.end.disconnect()
    this.audio = this.graph = this.copy = undefined
    return true
  }

  setVolume(volume: number) {
    this.volume = volume
    if (!this.audio) return
    // Through the effects the volume comes last, so turning it down doesn't change what they do.
    this.audio.volume = this.graph ? 1 : volume
    this.graph?.volume.gain.setTargetAtTime(volume, this.graph.ctx.currentTime, 0.015)
  }

  /**
   * Begins measuring the sound; call what it returns to stop. There are no scopes when that can't be
   * done, or not without risking silence on a locked phone, unless it `must` be.
   */
  watch(must: boolean): { scopes: Scopes | null; stop: () => void } {
    const { audio } = this
    const nothing = { scopes: null, stop: () => {} }
    if (!audio) return nothing
    if (!this.graph && !(isTouch() && this.makeCopy(audio))) {
      if (isTouch() && !must) return nothing
      this.build()
    }
    const meter = (this.meter ??= makeMeter(this.ctx()))
    if (this.watchers++ === 0) this.measure()
    this.wake()
    return {
      scopes: meter.scopes,
      stop: () => {
        if (--this.watchers > 0) return
        this.graph?.end.disconnect(meter.in)
        this.copy?.node?.disconnect()
        this.wake()
      },
    }
  }

  private ctx() {
    return (this.context ??= new AudioContext({ latencyHint: 'playback' }))
  }

  /** A copy of what the element plays, which leaves its own way to the loudspeakers alone. */
  private makeCopy(audio: Capturing): boolean {
    if (this.copy) return true
    const stream = audio.captureStream?.()
    if (!stream) return false
    this.copy = { stream }
    // Each song brings a track of its own.
    stream.addEventListener('addtrack', () => this.measure())
    return true
  }

  /** Wires what's playing to the meter, if anyone is watching. */
  private measure() {
    const { meter, graph, copy } = this
    if (!meter || this.watchers === 0) return
    copy?.node?.disconnect()
    if (graph) graph.end.connect(meter.in)
    else if (copy?.stream.getAudioTracks().length) {
      copy.node = new MediaStreamAudioSourceNode(this.ctx(), { mediaStream: copy.stream })
      copy.node.connect(meter.in)
    }
  }

  /** Runs the sound device while it's needed. */
  private wake() {
    clearTimeout(this.resting)
    const watched = this.watchers > 0 && document.visibilityState === 'visible'
    if (this.audio?.paused || !(this.graph || watched)) this.rest()
    else void this.context?.resume()
  }

  /** An idle sound device keeps some computers awake; the last echoes are let out first. */
  private rest() {
    clearTimeout(this.resting)
    this.resting = setTimeout(() => {
      if (this.audio?.paused || !this.graph) void this.context?.suspend()
    }, 5000)
  }

  private apply() {
    const { audio, settings: s } = this
    if (!audio) return
    const speed = s.on ? s.speed : 1
    // The default too, or the next song would go back to normal.
    audio.defaultPlaybackRate = audio.playbackRate = speed
    audio.preservesPitch = s.keepPitch
    const graph = this.graph ?? (changesSound(s) ? this.build() : undefined)
    if (!graph) return
    const stages = graph.effects(s)
    if (
      stages.length === graph.wired.length &&
      stages.every((stage, i) => stage.in === graph.wired[i].in)
    )
      return
    graph.source.disconnect()
    for (const { out } of graph.wired) out.disconnect()
    graph.wired = stages
    let from = graph.source
    for (const stage of stages) {
      from.connect(stage.in)
      from = stage.out
    }
    from.connect(graph.end)
  }

  private build() {
    const { audio } = this
    if (this.graph || !audio) return this.graph
    const ctx = this.ctx()
    const source = new MediaElementAudioSourceNode(ctx, { mediaElement: audio })
    const end = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' })
    const volume = new GainNode(ctx, { gain: this.volume })
    source.connect(end).connect(volume).connect(ctx.destination)
    this.graph = {
      ctx,
      source,
      end,
      volume,
      effects: makeEffects(ctx),
      wired: [],
    }
    audio.volume = 1
    this.measure()
    this.wake()
    return this.graph
  }
}

export const sound = new Sound()
export const useSound = () => useSyncExternalStore(sound.subscribe, sound.get)
