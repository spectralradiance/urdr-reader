// A thin, predictable layer over the Web Speech API. It speaks one segment at a time, so
// "pause" is really stop-and-remember: speechSynthesis.pause() is unreliable on Android and
// with some voices, and restarting a sentence is better than losing it.
//
// There's one speech engine per browser, so there's one Speaker: `speaker`, below.

import type { Segment } from './segments.ts'

export type SpeakerEvents = {
  /** A segment started being spoken. */
  onSegment?: (segment: Segment) => void
  /** The last segment finished. */
  onEnd?: () => void
}

export type SpeakerSettings = {
  voice: SpeechSynthesisVoice | null
  rate: number
  lang?: string
}

export type SpeakerState = { playing: boolean; index: number; error: string | null }

export const speechSupported = () =>
  typeof window !== 'undefined' &&
  'speechSynthesis' in window &&
  'SpeechSynthesisUtterance' in window

export class Speaker {
  private segments: Segment[] = []
  private index = 0
  /** Bumped on every start/stop so callbacks from cancelled utterances are ignored. */
  private run = 0
  private playing = false
  private error: string | null = null
  private events: SpeakerEvents = {}
  private settings: SpeakerSettings = { voice: null, rate: 1 }

  // A tiny external store, so React reads state with useSyncExternalStore.
  private listeners = new Set<() => void>()
  private snapshot: SpeakerState = { playing: false, index: 0, error: null }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  getSnapshot = () => this.snapshot
  private changed() {
    const { playing, index, error } = this
    const prev = this.snapshot
    if (prev.playing === playing && prev.index === index && prev.error === error) return
    this.snapshot = { playing, index, error }
    for (const l of this.listeners) l()
  }

  get length() {
    return this.segments.length
  }

  segment(i = this.index): Segment | undefined {
    return this.segments[i]
  }

  setEvents(events: SpeakerEvents) {
    this.events = events
  }

  /** Voice, speed and language for the next sentence; `restart` applies them now. */
  configure(settings: Partial<SpeakerSettings>, { restart = false } = {}) {
    this.settings = { ...this.settings, ...settings }
    if (restart && this.playing) this.play(this.index)
  }

  setSegments(segments: Segment[]) {
    this.stop()
    this.segments = segments
    this.index = 0
    this.changed()
  }

  /** Index of the first segment at or after `block`. */
  firstAt(block: number): number {
    const i = this.segments.findIndex((s) => s.block >= block)
    return i < 0 ? 0 : i
  }

  play(from = this.index) {
    if (!speechSupported() || !this.segments.length) return
    this.index = Math.min(Math.max(0, from), this.segments.length - 1)
    this.playing = true
    this.error = null
    const run = ++this.run
    speechSynthesis.cancel()
    this.speak(run)
  }

  stop() {
    this.run++
    this.playing = false
    if (speechSupported()) speechSynthesis.cancel()
    this.changed()
  }

  /** Jump by segments while playing or paused. */
  skip(delta: number) {
    const next = Math.min(Math.max(0, this.index + delta), this.segments.length - 1)
    if (this.playing) this.play(next)
    else {
      this.index = next
      this.changed()
    }
  }

  private speak(run: number) {
    const seg = this.segments[this.index]
    if (!seg) return
    const { voice, rate, lang } = this.settings
    const u = new SpeechSynthesisUtterance(seg.text)
    if (voice) u.voice = voice
    u.lang = voice?.lang ?? lang ?? ''
    u.rate = rate
    u.addEventListener('end', () => {
      if (run !== this.run) return
      if (this.index + 1 < this.segments.length) {
        this.index++
        this.speak(run)
      } else {
        this.playing = false
        this.changed()
        this.events.onEnd?.()
      }
    })
    u.addEventListener('error', (e) => {
      if (run !== this.run || e.error === 'interrupted' || e.error === 'canceled') return
      this.playing = false
      this.error = `Speech stopped (${e.error})`
      this.changed()
    })
    this.changed()
    this.events.onSegment?.(seg)
    speechSynthesis.speak(u)
  }
}

export const speaker = new Speaker()

/** Installed voices, waiting for the list when the browser loads it lazily (Chrome). */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!speechSupported()) return Promise.resolve([])
  const now = speechSynthesis.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices())
    speechSynthesis.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
}

/** The best voice for a language: the user's pick, else a local default, else any match. */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  lang: string | undefined,
  preferred?: string,
): SpeechSynthesisVoice | null {
  const chosen = preferred && voices.find((v) => v.voiceURI === preferred)
  if (chosen) return chosen
  const base = (lang ?? navigator.language).split('-')[0].toLowerCase()
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(base))
  return (
    matching.find((v) => v.default) ??
    matching.find((v) => v.localService) ??
    matching[0] ??
    voices.find((v) => v.default) ??
    null
  )
}
