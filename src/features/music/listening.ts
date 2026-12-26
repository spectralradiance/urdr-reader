import type { Listen, Track } from './types.ts'

/** Less than this was only passing through on the way to another song. */
const LEAST = 5
/** A longer silence between two signs of playing was the computer asleep, not music. */
const GAP = 10_000
const PENDING = 'urdr.listening'

interface Pending {
  /** What was on when this was last written, in case the app closes in the middle of a song. */
  current?: Listen
  /** Finished, but not yet known to be in the file. */
  queue: Listen[]
}

interface Options {
  send: (listens: Listen[]) => Promise<unknown>
  store?: Pick<Storage, 'getItem' | 'setItem'>
  now?: () => number
}

/** Keeps count of the time really spent hearing each song: pauses and skipped parts aren't in it. */
export class ListeningRecorder {
  private readonly options: Options
  private listen: Listen | undefined
  /** When the current song was last known to be sounding; null while it isn't. */
  private last: number | null = null
  private heardMs = 0
  private queue: Listen[]
  private sending = false

  constructor(options: Options) {
    this.options = options
    const { current, queue } = this.read()
    this.queue = current ? [...queue, current] : queue
    this.write()
    void this.send()
  }

  private now() {
    return (this.options.now ?? Date.now)()
  }

  begin(track: Track) {
    this.end()
    this.heardMs = 0
    this.listen = {
      id: crypto.randomUUID(),
      at: new Date(this.now()).toISOString(),
      seconds: 0,
      path: track.path,
      title: track.title,
      artist: track.artist,
      albumArtist: track.albumArtist,
      album: track.album,
      genre: track.genre,
      length: track.seconds,
    }
  }

  /** The song is sounding now; called again and again while it is. */
  heard() {
    if (!this.listen) return
    const now = this.now()
    const passed = this.last === null ? 0 : now - this.last
    this.last = now
    if (passed <= 0 || passed > GAP) return
    this.heardMs += passed
    const seconds = Math.round(this.heardMs / 1000)
    if (seconds === this.listen.seconds) return
    this.listen = { ...this.listen, seconds }
    if (seconds >= LEAST && seconds % 5 === 0) this.write()
  }

  /** Paused, or waiting for the file. */
  silent() {
    this.last = null
    if (this.listen && this.listen.seconds >= LEAST) this.write()
  }

  /** The song is over, or another was chosen. */
  end() {
    const { listen } = this
    this.listen = undefined
    this.last = null
    if (!listen || listen.seconds < LEAST) return this.write()
    this.queue.push(listen)
    this.write()
    void this.send()
  }

  private async send() {
    if (this.sending || !this.queue.length) return
    this.sending = true
    const batch = [...this.queue]
    try {
      await this.options.send(batch)
      const sent = new Set(batch.map((l) => l.id))
      this.queue = this.queue.filter((l) => !sent.has(l.id))
      this.write()
    } catch (e) {
      // Kept, and tried again after the next song or when the app is next opened.
      console.warn('Listening wasn’t saved yet', e)
      return
    } finally {
      this.sending = false
    }
    if (this.queue.length) void this.send()
  }

  private read(): Pending {
    try {
      const p = JSON.parse(this.options.store?.getItem(PENDING) ?? '{}') as Partial<Pending>
      return { current: p.current, queue: Array.isArray(p.queue) ? p.queue : [] }
    } catch {
      return { queue: [] }
    }
  }

  private write() {
    const current = this.listen && this.listen.seconds >= LEAST ? this.listen : undefined
    try {
      this.options.store?.setItem(PENDING, JSON.stringify({ current, queue: this.queue }))
    } catch {
      // Storage blocked or full: only a song cut off by closing the app is lost.
    }
  }
}

/** As others count them: a play is half the song, or four minutes of a long one. */
export const isPlay = (l: Listen) =>
  l.seconds >= Math.min(240, l.length ? Math.max(LEAST, l.length / 2) : 30)

export function listeningTotals(listens: readonly Listen[]) {
  return {
    seconds: listens.reduce((n, l) => n + l.seconds, 0),
    plays: listens.filter(isPlay).length,
    since: listens.reduce<string | undefined>((a, l) => (!a || l.at < a ? l.at : a), undefined),
  }
}
