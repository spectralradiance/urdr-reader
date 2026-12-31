import { useSyncExternalStore } from 'react'
import { db } from '../../db/db.ts'
import { player } from '../music/player.ts'
import { speaker } from '../tts/speaker.ts'

/**
 * What's being listened to: a podcast episode, or a recording in the library. Like the music
 * player it lives outside the pages, so it carries on while they change. The two take turns.
 */

export interface Recording {
  /** An episode's article, or a saved copy in the reader. */
  id: string
  title: string
  by?: string
  picture?: string
  /** The page with its words or notes. */
  page: string
  /** More than one when a text covers several recordings. */
  tracks: string[]
}

export interface Place {
  track: number
  seconds: number
}

export interface ListenerState {
  recording: Recording | null
  track: number
  playing: boolean
  rate: number
  notice: string | null
}

const RATE = 'urdr.listening-rate'
export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2]
/** Closer to the end than this is heard to the end: what's left is thanks and music. */
const NEARLY = 30
const SAVE_EVERY = 5000

class Listener {
  private state: ListenerState = {
    recording: null,
    track: 0,
    playing: false,
    rate: savedRate(),
    notice: null,
  }
  private audio: HTMLAudioElement | undefined
  /** Where to begin once the recording has loaded that far. */
  private wanted: number | undefined
  private savedAt = 0
  private readonly listeners = new Set<() => void>()
  private readonly timeListeners = new Set<() => void>()

  readonly subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => void this.listeners.delete(f)
  }
  readonly get = () => this.state
  readonly subscribeTime = (f: () => void) => {
    this.timeListeners.add(f)
    return () => void this.timeListeners.delete(f)
  }
  /** To the fraction of a second, for following words. */
  readonly exactly = () => this.wanted ?? this.audio?.currentTime ?? 0
  readonly time = () => Math.floor(this.exactly())
  readonly length = () => {
    const known = this.audio?.duration
    return known && Number.isFinite(known) ? known : 0
  }

  isOn = (id: string | undefined) => id !== undefined && this.state.recording?.id === id

  /** Plays a recording from a place in it, or from where the user last was. */
  async play(recording: Recording, at?: Place) {
    const on = this.isOn(recording.id) ? this.state : undefined
    // The same episode can be played from another file: the copy its transcript was made from.
    const sameFiles = on?.recording?.tracks.join() === recording.tracks.join()
    if (on && sameFiles && !at) return this.resume()
    this.save()
    const here = on && { track: on.track, seconds: this.exactly() }
    const heard = at || here ? undefined : await db.heard.get(recording.id)
    const place = at ?? here ?? (heard && !heard.done ? heard : { track: 0, seconds: 0 })
    const track = Math.min(place.track, recording.tracks.length - 1)
    const same = sameFiles && on?.track === track
    this.set({ recording, track, notice: null })
    if (same) this.seek(place.seconds)
    else this.load(place.seconds)
    this.resume()
  }

  toggle() {
    if (this.state.playing) this.pause()
    else this.resume()
  }

  pause() {
    this.audio?.pause()
  }

  seek(seconds: number) {
    if (!this.audio) return
    const at = Math.max(0, seconds)
    if (this.audio.readyState < HTMLMediaElement.HAVE_METADATA) this.wanted = at
    else this.audio.currentTime = Math.min(at, this.length() || at)
    this.tick()
  }

  by(seconds: number) {
    this.seek(this.exactly() + seconds)
  }

  setRate(rate: number) {
    localStorage.setItem(RATE, String(rate))
    if (this.audio) this.audio.playbackRate = this.audio.defaultPlaybackRate = rate
    this.set({ rate })
  }

  stop() {
    this.pause()
    this.save()
    this.wanted = undefined
    this.set({ recording: null, track: 0, playing: false, notice: null })
    this.audio?.removeAttribute('src')
    this.audio?.load()
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null
  }

  private load(seconds: number) {
    const { recording, track } = this.state
    if (!recording) return
    const audio = this.element()
    this.wanted = seconds
    audio.src = recording.tracks[track]
    audio.playbackRate = audio.defaultPlaybackRate = this.state.rate
  }

  private resume() {
    if (!this.state.recording) return
    // A refusal comes as an 'error' event too.
    this.element()
      .play()
      .catch(() => {})
  }

  private element(): HTMLAudioElement {
    if (this.audio) return this.audio
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.addEventListener('loadedmetadata', () => {
      if (this.wanted) audio.currentTime = this.wanted
      this.wanted = undefined
      this.tick()
    })
    audio.addEventListener('play', () => {
      player.pause()
      speaker.stop()
      this.set({ playing: true, notice: null })
      this.tellSystem()
    })
    audio.addEventListener('pause', () => {
      this.set({ playing: false })
      this.save()
    })
    audio.addEventListener('ended', () => {
      const { recording, track } = this.state
      if (!recording || track + 1 >= recording.tracks.length) return
      this.set({ track: track + 1 })
      this.load(0)
      this.resume()
    })
    for (const event of ['seeked', 'durationchange']) audio.addEventListener(event, this.tick)
    audio.addEventListener('timeupdate', () => {
      this.tick()
      if (!audio.paused && Date.now() - this.savedAt > SAVE_EVERY) this.save()
    })
    audio.addEventListener('error', () => {
      if (!this.state.recording || !audio.getAttribute('src')) return
      this.set({
        playing: false,
        notice: navigator.onLine
          ? 'That recording couldn’t be played.'
          : 'You’re offline, and this one is played from the web.',
      })
    })
    window.addEventListener('pagehide', () => this.save())
    // Music or the computer's voice was started: this waits.
    player.subscribe(() => player.get().playing && this.pause())
    speaker.subscribe(() => speaker.getSnapshot().playing && this.pause())
    return (this.audio = audio)
  }

  private save() {
    const { recording, track } = this.state
    // Not loaded yet: there's nothing new to say.
    if (!recording || !this.audio || this.wanted !== undefined || !this.length()) return
    this.savedAt = Date.now()
    const last = track + 1 >= recording.tracks.length
    void db.heard.put({
      id: recording.id,
      track,
      seconds: this.audio.currentTime,
      length: this.length(),
      done: last && this.length() - this.audio.currentTime < NEARLY,
      updatedAt: this.savedAt,
    })
  }

  /** The keyboard's media keys, and what the system shows beside the volume. */
  private tellSystem() {
    const { recording } = this.state
    if (!recording || !('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.metadata = new MediaMetadata({
      title: recording.title,
      artist: recording.by ?? 'Urdr',
      ...(recording.picture && { artwork: [{ src: recording.picture }] }),
    })
    ms.setActionHandler('play', () => this.resume())
    ms.setActionHandler('pause', () => this.pause())
    ms.setActionHandler('previoustrack', () => this.by(-15))
    ms.setActionHandler('nexttrack', () => this.by(30))
  }

  private readonly tick = () => {
    for (const f of this.timeListeners) f()
  }

  private set(patch: Partial<ListenerState>) {
    this.state = { ...this.state, ...patch }
    for (const f of this.listeners) f()
  }
}

function savedRate(): number {
  const rate = Number(localStorage.getItem(RATE) ?? 1)
  return RATES.includes(rate) ? rate : 1
}

export const listener = new Listener()
export const useListener = () => useSyncExternalStore(listener.subscribe, listener.get)
export const useListenerTime = () => useSyncExternalStore(listener.subscribeTime, listener.time)
export const useListenerLength = () => useSyncExternalStore(listener.subscribeTime, listener.length)
