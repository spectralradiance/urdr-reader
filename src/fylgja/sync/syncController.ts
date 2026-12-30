import {
  AuthError,
  EMPTY_BASE,
  NotFoundError,
  connect as connectRemote,
  connectDrive,
  remoteFor,
  sync,
  type Connection,
  type DriveKind,
  type OAuthClient,
  type Remote,
  type RemoteConfig,
  type RepoInfo,
  type SyncBase,
} from '@norn-apps/git-sync'
import type { Library } from '../library/library.ts'
import { logSync } from './syncLog.ts'
import { isLibraryFile, mergeLibraryFile, type SyncConflict } from './mergeRecords.ts'

/**
 * Keeps the library in step with the user's Git repository, Dropbox or Google Drive (docs/PLAN.md, phase 4): a sync
 * on launch, a few seconds after each change, when the tab comes back or is left, every five
 * minutes, and when the network returns. Settings live in this browser; the token is stored apart from them and never in
 * the library files.
 */

interface Saved {
  config: RemoteConfig
  branch: string
  /** `host` is missing from connections saved before there were cloud drives. */
  repo: Pick<RepoInfo, 'name' | 'webUrl' | 'isPrivate'> & Partial<Pick<RepoInfo, 'host'>>
  base: SyncBase
  lastSynced?: string
}

export type SyncStatus =
  | { state: 'off' }
  | { state: 'idle'; lastSynced?: string }
  /** `files` while a download long enough to wait for is under way. */
  | { state: 'syncing'; files?: { done: number; total: number }; lastSynced?: string }
  | { state: 'offline'; lastSynced?: string }
  | { state: 'error'; message: string; needsReconnect: boolean; lastSynced?: string }

export interface SyncSnapshot {
  status: SyncStatus
  repo: Saved['repo'] | null
  conflicts: SyncConflict[]
}

const SETTINGS_KEY = 'urdr.sync'
const TOKEN_KEY = 'urdr.sync.token'
const CONFLICTS_KEY = 'urdr.sync.conflicts'
const MAX_CONFLICTS = 50
const CHANGE_DELAY_MS = 3000
const STALE_MS = 60_000
/** While the app is open, so another device's edits turn up without a reload. */
const EVERY_MS = 5 * 60_000
/** Fewer files than this arrive before a count could be read. */
const SHOWN_FROM = 50

function load<T>(key: string): T | null {
  try {
    const text = localStorage.getItem(key)
    return text ? (JSON.parse(text) as T) : null
  } catch {
    return null
  }
}

function store(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
  } catch {
    // Storage blocked: sync works for this tab only.
  }
}

function loadToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

/** A fetch that failed to reach the host at all (browsers word it differently). */
const isNetworkError = (e: unknown) =>
  e instanceof TypeError && /fetch|network|load failed/i.test(e.message)

export class SyncController {
  private readonly library: Library
  private saved: Saved | null = load<Saved>(SETTINGS_KEY)
  private token: string | null = loadToken()
  private remote: Remote | null = null
  private status: SyncStatus
  private conflicts: SyncConflict[] = load<SyncConflict[]>(CONFLICTS_KEY) ?? []
  private snapshot: SyncSnapshot
  private readonly listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | null = null
  private again = false
  /** A change is waiting to be sent. */
  private waiting = false
  /** True while sync writes into the library, so those writes don't schedule another sync. */
  private applying = false

  constructor(library: Library) {
    this.library = library
    this.status =
      this.saved && this.token
        ? { state: 'idle', lastSynced: this.saved.lastSynced }
        : { state: 'off' }
    this.snapshot = this.makeSnapshot()
    library.subscribe(() => {
      if (!this.applying) this.schedule()
    })
  }

  /** Starts syncing in the background: now, and on the browser events that matter. */
  start(): Promise<void> {
    window.addEventListener('online', () => void this.syncNow())
    window.addEventListener('focus', () => {
      if (this.isStale()) void this.syncNow()
    })
    document.addEventListener('visibilitychange', () => {
      // On leaving, a change still waiting for its delay goes now.
      if (document.visibilityState === 'visible' ? this.isStale() : this.waiting)
        void this.syncNow()
    })
    setInterval(() => {
      if (document.visibilityState === 'visible') void this.syncNow()
    }, EVERY_MS)
    return this.syncNow()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = () => this.snapshot

  private makeSnapshot(): SyncSnapshot {
    return { status: this.status, repo: this.saved?.repo ?? null, conflicts: this.conflicts }
  }

  private emit() {
    this.snapshot = this.makeSnapshot()
    for (const l of this.listeners) l()
  }

  private setStatus(status: SyncStatus) {
    this.status = status
    this.emit()
  }

  private isStale() {
    const last = this.saved?.lastSynced
    return !last || Date.now() - Date.parse(last) > STALE_MS
  }

  private getRemote(): Remote | null {
    if (!this.saved || !this.token) return null
    this.remote ??= remoteFor(this.saved.config, this.token)
    return this.remote
  }

  /** Where the library is synced, for the books' files, which go beside it. */
  target(): { remote: Remote; branch: string } | null {
    const remote = this.getRemote()
    return remote && this.saved ? { remote, branch: this.saved.branch } : null
  }

  /** Checks the address and token, saves them, and runs the first sync. */
  async connect(url: string, token: string): Promise<RepoInfo> {
    return this.use(await connectRemote(url, token), token.trim())
  }

  /** The same for a cloud drive, with the token its sign-in ended with. */
  async connectDrive(kind: DriveKind, client: OAuthClient, token: string): Promise<RepoInfo> {
    return this.use(await connectDrive(kind, client, token, 'Urdr'), token)
  }

  private async use({ config, info }: Connection, token: string): Promise<RepoInfo> {
    this.token = token
    this.remote = null
    this.saved = {
      config,
      branch: info.defaultBranch,
      repo: {
        host: info.host,
        name: info.name,
        webUrl: info.webUrl,
        isPrivate: info.isPrivate,
      },
      // A new connection starts from nothing: the first sync merges this device's library
      // with whatever is already in the repository.
      base: EMPTY_BASE,
    }
    store(TOKEN_KEY, this.token)
    store(SETTINGS_KEY, this.saved)
    this.setStatus({ state: 'idle' })
    await this.syncNow()
    return info
  }

  /** Stops syncing and forgets the token. The library stays on this device. */
  disconnect() {
    clearTimeout(this.timer)
    this.saved = null
    this.token = null
    this.remote = null
    store(SETTINGS_KEY, null)
    store(TOKEN_KEY, null)
    this.setStatus({ state: 'off' })
  }

  dismissConflict(index: number) {
    this.conflicts = this.conflicts.filter((_, i) => i !== index)
    store(CONFLICTS_KEY, this.conflicts)
    this.emit()
  }

  /** Syncs a few seconds after the last change, so a burst of edits makes one commit. */
  schedule() {
    if (!this.saved) return
    this.waiting = true
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.syncNow(), CHANGE_DELAY_MS)
  }

  /** Syncs now, or right after the sync already running. */
  syncNow(): Promise<void> {
    clearTimeout(this.timer)
    this.waiting = false
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.run().finally(() => {
      this.running = null
      if (this.again) {
        this.again = false
        void this.syncNow()
      }
    })
    return this.running
  }

  private async run() {
    const remote = this.getRemote()
    const saved = this.saved
    if (!remote || !saved) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setStatus({ state: 'offline', lastSynced: saved.lastSynced })
      return
    }
    this.setStatus({ state: 'syncing', lastSynced: saved.lastSynced })
    try {
      const result = await this.library.exclusive(() =>
        sync<SyncConflict>({
          remote,
          branch: saved.branch,
          base: saved.base,
          include: isLibraryFile,
          merge: mergeLibraryFile,
          message: 'Update library from Urdr',
          onProgress: (done, total) => {
            if (total < SHOWN_FROM || this.saved !== saved) return
            this.setStatus({
              state: 'syncing',
              files: { done, total },
              lastSynced: saved.lastSynced,
            })
          },
          local: {
            read: () => this.library.readFiles(),
            apply: async (changes) => {
              this.applying = true
              try {
                await this.library.applyFiles(changes)
              } finally {
                this.applying = false
              }
            },
          },
        }),
      )
      // Disconnected meanwhile: don't bring the settings back.
      if (this.saved !== saved) return
      saved.base = result.base
      saved.lastSynced = new Date().toISOString()
      store(SETTINGS_KEY, saved)
      const count = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'change' : 'changes'}`
      const parts = [
        result.pulled.length && `${count(result.pulled.length)} received`,
        result.pushed.length && `${count(result.pushed.length)} sent`,
      ].filter(Boolean)
      logSync(parts.length ? `Library synced: ${parts.join(', ')}` : 'Library checked: up to date')
      const found = result.merged.flatMap((m) => m.conflicts)
      if (found.length) {
        this.conflicts = [...found, ...this.conflicts].slice(0, MAX_CONFLICTS)
        store(CONFLICTS_KEY, this.conflicts)
      }
      this.setStatus({ state: 'idle', lastSynced: saved.lastSynced })
    } catch (e) {
      if (isNetworkError(e)) {
        logSync('Couldn’t reach the repository; it will try again', true)
        this.setStatus({ state: 'offline', lastSynced: saved.lastSynced })
        return
      }
      console.error('Sync failed', e)
      logSync(`Library sync failed: ${e instanceof Error ? e.message : String(e)}`, true)
      this.setStatus({
        state: 'error',
        message: e instanceof Error ? e.message : String(e),
        needsReconnect: e instanceof AuthError || e instanceof NotFoundError,
        lastSynced: saved.lastSynced,
      })
    }
  }
}
