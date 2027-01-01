import {
  SyncController as Controller,
  syncInBrowser,
  type SyncControllerOptions,
  type SyncSaved,
  type SyncStore,
} from '@norn-apps/git-sync'
import type { Library } from '../library/library.ts'
import { hosts as allHosts, syncedWith } from './exchange.ts'
import type { SyncConflict } from './mergeRecords.ts'
import { syncLibrary } from './syncLibrary.ts'
import { logSync } from './syncLog.ts'

/**
 * Keeps the library in step with the user's own computer (exchange.ts), Git repository, Dropbox or
 * Google Drive (docs/PLAN.md, phase 4). The controller itself is @norn-apps/git-sync's, shared with Verdandi Writer; here are
 * Urdr's files, storage and log. Settings live in this browser; the token is stored apart from them
 * and never in the library files.
 */
export type SyncController = Controller<SyncConflict>

/** The folder Urdr makes in a cloud drive. */
export const DRIVE_FOLDER = 'Urdr'

const SETTINGS_KEY = 'urdr.sync'
const TOKEN_KEY = 'urdr.sync.token'
const CONFLICTS_KEY = 'urdr.sync.conflicts'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function load<T>(key: string): T | null {
  try {
    return JSON.parse(read(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

function store(key: string, text: string | null) {
  try {
    if (text === null) localStorage.removeItem(key)
    else localStorage.setItem(key, text)
  } catch {
    // Storage blocked: sync works for this tab only.
  }
}

const browserStore: SyncStore<SyncConflict> = {
  load: async () => load<SyncSaved>(SETTINGS_KEY),
  save: async (saved) => store(SETTINGS_KEY, saved && JSON.stringify(saved)),
  loadToken: async () => read(TOKEN_KEY),
  saveToken: async (token) => store(TOKEN_KEY, token),
  loadConflicts: async () => load<SyncConflict[]>(CONFLICTS_KEY) ?? [],
  saveConflicts: async (conflicts) => store(CONFLICTS_KEY, JSON.stringify(conflicts)),
}

const count = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'change' : 'changes'}`

export function createSyncController(
  library: Library,
  hosts: SyncControllerOptions<SyncConflict>['hosts'] = allHosts,
): SyncController {
  /** True while sync writes into the library, so those writes don't schedule another sync. */
  let applying = false
  const controller = new Controller<SyncConflict>({
    store: browserStore,
    hosts,
    changeDelayMs: 3000,
    maxConflicts: 50,
    // Fewer files than this arrive before a count could be read.
    progressFrom: 50,
    sync: (run) =>
      syncLibrary(library, { ...run, message: 'Update library from Urdr' }, async (changes) => {
        applying = true
        try {
          await library.applyFiles(changes)
        } finally {
          applying = false
        }
      }),
    onSynced: ({ pulled, pushed, base }) => {
      syncedWith(base.commit)
      const parts = [
        pulled.length && `${count(pulled.length)} received`,
        pushed.length && `${count(pushed.length)} sent`,
      ].filter(Boolean)
      logSync(parts.length ? `Library synced: ${parts.join(', ')}` : 'Library checked: up to date')
    },
    onFailed: (e, offline) =>
      logSync(
        offline
          ? 'Couldn’t reach the other side; it will try again'
          : `Library sync failed: ${e instanceof Error ? e.message : String(e)}`,
        true,
      ),
  })
  library.subscribe(() => {
    if (!applying) controller.schedule()
  })
  return controller
}

export { syncInBrowser }
