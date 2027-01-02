import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, dirname } from 'node:path'
import { replace } from './library.ts'

export interface Device {
  id: string
  name: string
  /** When it was let in, and last used, in UTC. */
  added: string
  seen: string
}
interface Kept extends Device {
  /** Of the secret only that device has. */
  hash: string
}
interface Saved {
  v: 1
  on: boolean
  /** Whether it stops when Urdr is closed. */
  onlyOpen?: boolean
  devices: Kept[]
}

/** No letters or digits that are easily taken for each other. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const LENGTH = 8
const CODE_MS = 10 * 60_000
/** Wrong codes before the real one stops working. */
const TRIES = 5
/** When each was last used is written down no more often than this. */
const SEEN_MS = 60 * 60_000

const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const plain = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '')

/**
 * The devices the user has let in, each with a secret of its own, so any of them can be shut out
 * alone. Only a hash of the secret is kept. A device gets one by giving the code this computer shows.
 */
export class Devices {
  private readonly file: string
  private readonly now: () => number
  private saved: Promise<Saved> | undefined
  private code: { text: string; until: number; tries: number } | null = null

  constructor(file: string, now = Date.now) {
    this.file = file
    this.now = now
  }

  private load(): Promise<Saved> {
    return (this.saved ??= readFile(this.file, 'utf8').then(
      (text) => JSON.parse(text) as Saved,
      (e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e
        return { v: 1, on: false, devices: [] }
      },
    ))
  }

  private async save() {
    await replace(dirname(this.file), basename(this.file), JSON.stringify(await this.load()))
  }

  async isOn() {
    return (await this.load()).on
  }

  async turn(on: boolean) {
    if (!on) this.code = null
    ;(await this.load()).on = on
    await this.save()
  }

  /** Whether to go on sharing while Urdr is closed, where something can (whileClosed.ts). */
  async sharesWhenClosed() {
    const { on, onlyOpen } = await this.load()
    return on && !onlyOpen
  }

  async setOnlyOpen(onlyOpen: boolean) {
    ;(await this.load()).onlyOpen = onlyOpen
    await this.save()
  }

  async list(): Promise<Device[]> {
    return (await this.load()).devices.map(({ id, name, added, seen }) => ({
      id,
      name,
      added,
      seen,
    }))
  }

  /** A code that lets one device in, for a few minutes. It replaces any earlier one. */
  newCode(): { code: string; until: number } {
    const text = Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join('')
    this.code = { text, until: this.now() + CODE_MS, tries: 0 }
    return { code: `${text.slice(0, 4)} ${text.slice(4)}`, until: this.code.until }
  }

  /** The new device's secret, or null if the code isn't the one shown. */
  async letIn(code: string, name: string): Promise<string | null> {
    const { code: shown } = this
    if (!shown || this.now() > shown.until) return null
    if (sha(plain(code)) !== sha(shown.text)) {
      if (++shown.tries >= TRIES) this.code = null
      return null
    }
    this.code = null
    const secret = randomBytes(32).toString('base64url')
    const at = new Date(this.now()).toISOString()
    const { devices } = await this.load()
    devices.push({
      id: randomUUID(),
      name: name.trim().slice(0, 60) || 'A device',
      added: at,
      seen: at,
      hash: sha(secret),
    })
    await this.save()
    return secret
  }

  /** Whose secret this is. */
  async known(secret: string | undefined): Promise<Device | null> {
    if (!secret) return null
    const hash = sha(secret)
    const device = (await this.load()).devices.find((d) => d.hash === hash)
    if (!device) return null
    if (this.now() - Date.parse(device.seen) > SEEN_MS) {
      device.seen = new Date(this.now()).toISOString()
      await this.save()
    }
    return device
  }

  async remove(id: string) {
    const saved = await this.load()
    saved.devices = saved.devices.filter((d) => d.id !== id)
    await this.save()
  }
}
