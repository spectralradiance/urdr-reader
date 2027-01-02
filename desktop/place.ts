import { createHash } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { connect, createServer, type Server, type Socket } from 'node:net'
import { join } from 'node:path'

/** 'mine' has whoever holds the place leave it; 'wait' stands by until they do. */
type Word = 'mine' | 'wait'

export const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * Sharing is done by one program at a time: Urdr while it's open, and otherwise the part that runs
 * in the background (background.ts). Each keeps in memory what the other would change.
 *
 * Whoever shares listens at an address that the system lets only one program have, and frees when
 * that program ends, however it ends. The others stay connected to it, so they know at once.
 */
export class Place {
  private readonly address: string
  private server: Server | undefined
  private readonly sockets = new Map<Socket, Word | undefined>()
  /** Called when another program wants the place, which is then to be left. */
  asked: () => void = () => {}

  /** One for each folder of app data, so a trial and the real thing don't meet. */
  constructor(userData: string) {
    const name = createHash('sha256').update(userData.toLowerCase()).digest('hex').slice(0, 16)
    this.address =
      process.platform === 'win32' ? `\\\\.\\pipe\\urdr-${name}` : join(userData, 'sharing.sock')
  }

  get held() {
    return this.server !== undefined
  }

  /** Whether another program stands by to share once this one ends. */
  get awaited() {
    return [...this.sockets.values()].includes('wait')
  }

  /**
   * Resolves once the place is this program's. With `patience`, others get that long to take it
   * first, as one does that has just asked for it.
   */
  async hold(word: Word, patience = 0): Promise<void> {
    let until = Date.now() + patience
    for (;;) {
      if (await this.standBy(word)) until = 0
      else if (Date.now() >= until && (await this.listen())) return
      else await pause(50)
    }
  }

  /** Stays with whoever has the place until they've left it. False if nobody has it. */
  private standBy(word: Word): Promise<boolean> {
    return new Promise((done) => {
      let met = false
      const socket = connect(this.address, () => {
        met = true
        socket.write(word)
      })
      socket.on('error', (e: NodeJS.ErrnoException) => {
        // Left behind by a program that was stopped. Windows leaves nothing.
        if (e.code === 'ECONNREFUSED') void rm(this.address, { force: true })
      })
      socket.on('close', () => done(met))
      socket.resume()
    })
  }

  private listen(): Promise<boolean> {
    return new Promise((done, fail) => {
      const server = createServer((socket) => {
        this.sockets.set(socket, undefined)
        socket.on('error', () => {})
        socket.on('close', () => this.sockets.delete(socket))
        socket.on('data', (said) => {
          const word = said.toString() as Word
          this.sockets.set(socket, word)
          if (word === 'mine') this.asked()
        })
      })
      server.once('error', (e: NodeJS.ErrnoException) =>
        e.code === 'EADDRINUSE' ? done(false) : fail(e),
      )
      server.listen(this.address, () => {
        this.server = server
        done(true)
      })
    })
  }

  async leave(): Promise<void> {
    const { server } = this
    if (!server) return
    this.server = undefined
    await new Promise((done) => {
      server.close(done)
      for (const socket of this.sockets.keys()) socket.destroy()
    })
  }
}
