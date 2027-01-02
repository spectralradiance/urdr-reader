import { useSyncExternalStore } from 'react'
import { addListens, trackUrl } from './collection.ts'
import { subscribe as onDownloads, whereIs } from './downloads.ts'
import { ListeningRecorder } from './listening.ts'
import { sound } from './sound.ts'
import type { BandcampRelease, Track } from './types.ts'

/**
 * What's playing. It lives outside the pages, so music carries on while the user reads, changes
 * tabs or looks through the library.
 */

export interface PlayerState {
  queue: Track[]
  /** Which of the queue is on; -1 when nothing is. */
  at: number
  playing: boolean
  /** The song that's on is still being downloaded, and starts when it's here. */
  waiting: boolean
  shuffle: boolean
  repeat: boolean
  volume: number
  /** The Bandcamp release whose player is open, instead of the queue. */
  bandcamp: BandcampRelease | null
  notice: string | null
  /** The song the notice is about: its file is gone, or can't be played. */
  failed: Track | null
}

const VOLUME = 'urdr.volume'

export function shuffled<T>(list: readonly T[], random = Math.random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** On a phone or tablet, only what's there or on its way is played. */
const playable = (t: Track) => whereIs(t) !== 'away'

/** The next song in a direction that can be played; -1 when there's none. */
export function nextPlayable(
  queue: readonly Track[],
  at: number,
  by: 1 | -1,
  repeat = false,
  can = playable,
): number {
  for (let i = at + by; i >= 0 && i < queue.length; i += by) if (can(queue[i])) return i
  return repeat && by > 0 ? queue.findIndex(can) : -1
}

class Player {
  private state: PlayerState = {
    queue: [],
    at: -1,
    playing: false,
    waiting: false,
    shuffle: false,
    repeat: false,
    volume: savedVolume(),
    bandcamp: null,
    notice: null,
    failed: null,
  }
  private audio: HTMLAudioElement | undefined
  /** Ends what listens to it, when another takes its place. */
  private heard = new AbortController()
  private readonly listeners = new Set<() => void>()
  private readonly timeListeners = new Set<() => void>()
  /** The queue as it was given, to go back to when shuffle is turned off. */
  private inOrder: Track[] = []
  /** Songs in a row that wouldn't play, so a missing folder doesn't race through the queue. */
  private failures = 0
  private readonly recorder = new ListeningRecorder({ send: addListens, store: localStorage })

  constructor() {
    onDownloads(() => {
      if (this.state.waiting && whereIs(this.current()!) !== 'coming') this.start(this.state.at)
    })
  }

  readonly subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => void this.listeners.delete(f)
  }
  readonly get = () => this.state

  /** Seconds change several times a second, so only what shows them listens for them. */
  readonly subscribeTime = (f: () => void) => {
    this.timeListeners.add(f)
    return () => void this.timeListeners.delete(f)
  }
  readonly time = () => Math.floor(this.audio?.currentTime ?? 0)
  readonly length = () => {
    const known = this.audio?.duration
    return known && Number.isFinite(known) ? known : (this.current()?.seconds ?? 0)
  }

  current(): Track | undefined {
    return this.state.queue[this.state.at]
  }

  /** Plays these songs, beginning with one of them. */
  play(all: Track[], from = 0) {
    const tracks = all.filter(playable)
    if (!tracks.length) return
    const before = all.slice(0, from).filter(playable).length
    const at = before < tracks.length ? before : 0
    this.inOrder = tracks
    const { shuffle } = this.state
    const queue = shuffle ? [tracks[at], ...shuffled(tracks.filter((_, i) => i !== at))] : tracks
    this.failures = 0
    this.set({ queue, bandcamp: null })
    this.start(shuffle ? 0 : at)
  }

  /** Plays these in a random order. */
  playShuffled(all: Track[]) {
    const tracks = all.filter(playable)
    if (!tracks.length) return
    this.set({ shuffle: true })
    this.play(tracks, Math.floor(Math.random() * tracks.length))
  }

  /** Adds songs to the end of the queue, starting them if nothing was on. */
  add(all: Track[]) {
    const tracks = all.filter(playable)
    if (!this.current()) return this.play(tracks)
    this.inOrder = [...this.inOrder, ...tracks]
    this.set({ queue: [...this.state.queue, ...tracks] })
  }

  toggle() {
    if (!this.current() || this.state.waiting) return
    if (this.state.playing) this.element().pause()
    else {
      this.set({ bandcamp: null })
      this.resume()
    }
  }

  pause() {
    this.audio?.pause()
  }

  /** Previous goes back to the start of the song first, as players do. */
  skip(by: 1 | -1) {
    const { at, queue, repeat } = this.state
    if (by < 0 && (this.audio?.currentTime ?? 0) > 4) return this.seek(0)
    const next = nextPlayable(queue, at, by, repeat)
    if (next >= 0) this.start(next)
    else if (by < 0) this.seek(0)
    else this.stop()
  }

  jump(at: number) {
    this.failures = 0
    this.start(at)
  }

  seek(seconds: number) {
    if (this.audio) this.audio.currentTime = seconds
    this.tick()
  }

  setVolume(volume: number) {
    this.element()
    sound.setVolume(volume)
    localStorage.setItem(VOLUME, String(volume))
    this.set({ volume })
  }

  toggleShuffle() {
    const current = this.current()
    const shuffle = !this.state.shuffle
    const rest = this.inOrder.filter((t) => t !== current)
    const queue = shuffle ? [...(current ? [current] : []), ...shuffled(rest)] : this.inOrder
    this.set({ shuffle, queue, at: current ? queue.indexOf(current) : -1 })
  }

  toggleRepeat() {
    this.set({ repeat: !this.state.repeat })
  }

  /** Opens Bandcamp's own player, and quietens this one. */
  openBandcamp(release: BandcampRelease | null) {
    if (release) this.audio?.pause()
    this.set({ bandcamp: release, ...(release && { notice: null, failed: null }) })
  }

  dismissNotice() {
    this.set({ notice: null, failed: null })
  }

  stop() {
    this.audio?.pause()
    this.unload()
    this.set({ queue: [], at: -1, playing: false, waiting: false })
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null
  }

  private start(at: number): void {
    const track = this.state.queue[at]
    if (!track) return
    const where = whereIs(track)
    if (where === 'away') {
      // Taken off this device since it was put in the queue.
      const next = nextPlayable(this.state.queue, at, 1)
      return next >= 0 ? this.start(next) : this.stop()
    }
    if (where === 'coming') {
      this.audio?.pause()
      this.unload()
      return this.set({ at, waiting: true, playing: false, notice: null, failed: null })
    }
    if (this.audio && sound.release()) {
      this.heard.abort()
      this.audio.pause()
      this.audio.removeAttribute('src')
      this.audio = undefined
    }
    this.recorder.begin(track)
    this.element().src = trackUrl(track)
    this.set({ at, waiting: false, notice: null, failed: null })
    this.resume()
  }

  private unload() {
    this.recorder.end()
    this.audio?.removeAttribute('src')
    this.audio?.load()
  }

  private resume() {
    // A refusal to play comes as an 'error' event too, which moves on to the next song.
    this.element()
      .play()
      .catch(() => {})
  }

  /** The audio element, made when first needed. */
  private element(): HTMLAudioElement {
    if (this.audio) return this.audio
    const audio = new Audio()
    audio.preload = 'auto'
    audio.volume = this.state.volume
    this.heard = new AbortController()
    const { signal } = this.heard
    const on = (event: keyof HTMLMediaElementEventMap, f: () => void) =>
      audio.addEventListener(event, f, { signal })
    on('play', () => {
      this.set({ playing: true })
      this.tellSystem()
    })
    on('playing', () => {
      this.failures = 0
      this.recorder.heard()
    })
    on('waiting', () => this.recorder.silent())
    on('pause', () => {
      this.recorder.silent()
      this.set({ playing: false })
    })
    on('ended', () => this.skip(1))
    on('timeupdate', () => {
      if (!audio.paused) this.recorder.heard()
      this.tick()
    })
    on('durationchange', () => this.tick())
    on('error', () => {
      const track = this.current()
      if (!track || !audio.getAttribute('src')) return
      this.failures++
      const next = nextPlayable(this.state.queue, this.state.at, 1)
      const goOn = this.failures < 3 && next >= 0
      if (goOn) this.start(next)
      this.set({
        notice: `“${track.title}” couldn’t be played.`,
        failed: track,
        playing: goOn,
      })
    })
    sound.use(audio, this.state.volume, signal)
    return (this.audio = audio)
  }

  /** The keyboard's media keys, and what Windows shows beside the volume. */
  private tellSystem() {
    const track = this.current()
    if (!track || !('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album,
    })
    ms.setActionHandler('play', () => !this.state.playing && this.toggle())
    ms.setActionHandler('pause', () => this.pause())
    ms.setActionHandler('previoustrack', () => this.skip(-1))
    ms.setActionHandler('nexttrack', () => this.skip(1))
  }

  private tick() {
    for (const f of this.timeListeners) f()
  }

  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch }
    for (const f of this.listeners) f()
  }
}

function savedVolume(): number {
  const v = Number(localStorage.getItem(VOLUME) ?? 1)
  return v >= 0 && v <= 1 ? v : 1
}

export const player = new Player()
export const usePlayer = () => useSyncExternalStore(player.subscribe, player.get)
export const usePlayerTime = () => useSyncExternalStore(player.subscribeTime, player.time)
