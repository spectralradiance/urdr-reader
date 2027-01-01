import { useSyncExternalStore } from 'react'
import { clamp } from '../music/equalizer.ts'
import { Kit, SOUND_IDS, SOUNDS, type SoundId } from './sounds.ts'

export interface AmbientState {
  /** Whether they can be heard. Never on when the app opens. */
  playing: boolean
  /** 0 to 1, for all of them together. */
  volume: number
  /** The sounds chosen, and how loud each is, 0 to 1. */
  levels: Partial<Record<SoundId, number>>
}

const STORED = 'urdr.ambient'
/** How loud a sound is when it's first chosen, and all of them together at first. */
const LEVEL = 0.7
const VOLUME = 0.8

/** What was stored, without anything missing or odd. */
export function readAmbient(text: string | null): AmbientState {
  const state: AmbientState = { playing: false, volume: VOLUME, levels: {} }
  try {
    const stored = (JSON.parse(text ?? '{}') ?? {}) as {
      volume?: unknown
      levels?: Record<string, unknown>
    }
    if (typeof stored.volume === 'number') state.volume = clamp(stored.volume, 0, 1)
    for (const id of SOUND_IDS) {
      const level = stored.levels?.[id]
      if (typeof level === 'number') state.levels[id] = clamp(level, 0, 1)
    }
  } catch {
    // Damaged: nothing is chosen.
  }
  return state
}

/** Ears hear loudness by ratio, so the first half of a slider should do as much as the second. */
const heard = (level: number) => level ** 2

/** Seconds that sounds take to come and go. */
const FADE = 0.4

/**
 * Background sounds, apart from the music player: they go on over music, a podcast or reading
 * aloud, and while pages change.
 */
class Ambient {
  private state = readAmbient(globalThis.localStorage?.getItem(STORED) ?? null)
  private readonly listeners = new Set<() => void>()
  private out: { ctx: AudioContext; all: GainNode } | undefined
  private readonly on = new Map<SoundId, { kit: Kit; gain: GainNode }>()
  private resting: ReturnType<typeof setTimeout> | undefined

  readonly subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => void this.listeners.delete(f)
  }
  readonly get = () => this.state

  /** Chooses a sound, which starts them if they were paused, or takes it away. */
  toggle(id: SoundId) {
    const { [id]: level, ...others } = this.state.levels
    if (level === undefined) this.set({ levels: { ...others, [id]: LEVEL }, playing: true })
    else
      this.set({
        levels: others,
        playing: this.state.playing && Object.keys(others).length > 0,
      })
  }

  setLevel(id: SoundId, level: number) {
    if (id in this.state.levels) this.set({ levels: { ...this.state.levels, [id]: level } })
  }

  setVolume(volume: number) {
    this.set({ volume })
  }

  setPlaying(playing: boolean) {
    this.set({ playing: playing && Object.keys(this.state.levels).length > 0 })
  }

  private set(patch: Partial<AmbientState>) {
    this.state = { ...this.state, ...patch }
    const { volume, levels } = this.state
    localStorage.setItem(STORED, JSON.stringify({ volume, levels }))
    this.apply()
    for (const f of this.listeners) f()
  }

  private apply() {
    const { playing, volume, levels } = this.state
    if (!playing && !this.out) return
    const { ctx, all } = (this.out ??= this.open())
    const slide = (gain: GainNode, to: number) =>
      gain.gain.setTargetAtTime(to, ctx.currentTime, FADE / 4)
    clearTimeout(this.resting)
    slide(all, playing ? heard(volume) : 0)
    if (!playing) {
      // An idle sound device keeps some computers awake.
      this.resting = setTimeout(() => {
        for (const id of this.on.keys()) this.end(id)
        void ctx.suspend()
      }, FADE * 2000)
      return
    }
    void ctx.resume()
    for (const id of this.on.keys()) if (levels[id] === undefined) this.end(id, FADE)
    for (const id of SOUND_IDS) {
      const level = levels[id]
      if (level === undefined) continue
      let part = this.on.get(id)
      if (!part) {
        part = { kit: new Kit(ctx), gain: new GainNode(ctx, { gain: 0 }) }
        part.gain.connect(all)
        SOUNDS[id].make(part.kit, part.gain)
        this.on.set(id, part)
      }
      slide(part.gain, heard(level) * SOUNDS[id].trim)
    }
  }

  private end(id: SoundId, fade = 0) {
    const part = this.on.get(id)
    if (!part) return
    this.on.delete(id)
    part.gain.gain.setTargetAtTime(0, part.gain.context.currentTime, fade / 4)
    setTimeout(() => {
      part.kit.stop()
      part.gain.disconnect()
    }, fade * 2000)
  }

  private open() {
    const ctx = new AudioContext({ latencyHint: 'playback' })
    const all = new GainNode(ctx, { gain: 0 })
    // Several loud ones together would otherwise crackle.
    const limit = new DynamicsCompressorNode(ctx, { threshold: -6, knee: 6, ratio: 12 })
    all.connect(limit).connect(ctx.destination)
    return { ctx, all }
  }
}

export const ambient = new Ambient()
export const useAmbient = () => useSyncExternalStore(ambient.subscribe, ambient.get)
