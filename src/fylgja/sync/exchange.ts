import {
  AuthError,
  connect,
  connectDrive,
  ConflictError,
  HostError,
  LocalChangedError,
  NotFoundError,
  remoteFor,
  type BinaryFiles,
  type Connection,
  type Fetch,
  type HostKind,
  type Remote,
  type RemoteConfig,
  type StoredFile,
  type SyncController,
  type SyncRepo,
} from '@norn-apps/git-sync'
import { fromComputer } from '../storage/computer.ts'
import { inDesktopApp } from '../storage/folderFileStore.ts'

/**
 * Syncing with the user's own computer and nothing else. The desktop app keeps the place where their
 * devices meet (desktop/exchange.ts), and its own window syncs with it as the others do.
 */

/** A kind of host only Urdr knows, so the shared package's list of them hasn't got it. */
const EXCHANGE = 'exchange' as HostKind
const ADDRESS = 'urdr:exchange'

/** Whether a connection is to the computer, rather than to a repository or a drive. */
export const isExchange = (repo: SyncRepo | null) => repo?.host === EXCHANGE

/** A computer that's asleep gives no answer at all, which a browser would wait minutes for. */
const PATIENCE = 10_000

async function ask(path: string, init?: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`/exchange/${path}`, { ...init, headers: { 'x-urdr': '1' } })
  } catch (e) {
    // Said as browsers say they're offline, which is what it comes to.
    throw new TypeError('Failed to fetch: no network path to the computer', { cause: e })
  }
  if (response.ok) return response
  // What the private network answers when Urdr isn't open on the computer.
  if ([502, 503, 504].includes(response.status))
    throw new TypeError('Failed to fetch: no network path to the computer')
  const said = await response.text()
  if (response.status === 401) throw new AuthError('This device isn’t let in any more.')
  if (response.status === 404) throw new NotFoundError(said)
  if (response.status === 409) throw new ConflictError(said)
  throw new HostError(`The computer answered: ${said}`, response.status)
}

const post = (path: string, body: unknown) =>
  ask(path, { method: 'POST', body: JSON.stringify(body) })

class ExchangeRemote implements Remote {
  readonly host = EXCHANGE
  readonly batch = 400

  async info() {
    return {
      host: EXCHANGE,
      name: inDesktopApp() ? 'your other devices' : 'your computer',
      webUrl: '',
      defaultBranch: 'main',
      canPush: true,
      isPrivate: true,
    }
  }

  async head(): Promise<string | null> {
    const response = await ask('head', { signal: AbortSignal.timeout(PATIENCE) })
    return ((await response.json()) as { head: string | null }).head
  }

  async tree(commit: string) {
    try {
      const response = await ask(`tree?${new URLSearchParams({ at: commit })}`)
      return new Map(Object.entries((await response.json()) as Record<string, string>))
    } catch (e) {
      // Another device sent something since the head was read: start again, without a fuss.
      if (e instanceof ConflictError) throw new LocalChangedError(e.message)
      throw e
    }
  }

  async readBlobs(ids: string[]) {
    const found = (await (await post('blobs', ids)).json()) as Record<string, string>
    return new Map(Object.entries(found))
  }

  async readBlob(id: string) {
    const text = (await this.readBlobs([id])).get(id)
    if (text === undefined) throw new NotFoundError(`The computer no longer has version ${id}`)
    return text
  }

  async commit({ parent, changes }: Parameters<Remote['commit']>[0]) {
    const response = await post('commit', {
      parent,
      changes: changes.map(({ path, content }) => ({ path, content })),
    })
    return ((await response.json()) as { head: string }).head
  }

  /** The computer has every ebook in its folder already, so its own window leaves them be. */
  readonly binary: BinaryFiles | undefined = inDesktopApp()
    ? undefined
    : {
        // Nothing here limits a file, but the sizes are still counted in whole numbers.
        maxBytes: 2 ** 31,
        list: async () => (await (await ask('books')).json()) as StoredFile[],
        read: async (name) => (await ask(`book/${encodeURIComponent(name)}`)).arrayBuffer(),
        store: async (body) => {
          const response = await ask('upload', { method: 'PUT', body })
          return ((await response.json()) as { id: string }).id
        },
        add: async ({ files }) => {
          const response = await post(
            'books',
            files.map(({ path, blob }) => ({ path, blob })),
          )
          return ((await response.json()) as { head: string }).head
        },
      }
}

/** How the sync controller reaches every place it can: these, and the shared package's. */
export const hosts = {
  connect: async (url: string, token: string, fetchFn?: Fetch): Promise<Connection> => {
    if (url !== ADDRESS) return connect(url, token, fetchFn)
    const remote = new ExchangeRemote()
    // Says now if the computer can't be reached, before this counts as connected.
    await remote.head()
    const config = { host: EXCHANGE, origin: ADDRESS, path: 'library' }
    return { config, remote, info: await remote.info() }
  },
  connectDrive,
  remoteFor: (config: RemoteConfig, token: string, fetchFn?: Fetch): Remote =>
    config.host === EXCHANGE ? new ExchangeRemote() : remoteFor(config, token, fetchFn),
}

/** The secret is in a cookie, so there's none to keep here. */
export const connectExchange = <C>(controller: SyncController<C>) =>
  controller.connect(ADDRESS, 'in a cookie')

const LOOK_MS = 10_000
/** What this device last synced with, to tell when there's something new. */
let synced: string | null = null
export const syncedWith = (head: string | null) => {
  synced = head
}

/**
 * Looks often whether another device has sent something, so going from one to the other feels like
 * the same book. It costs one small question, where a whole sync reads every record.
 */
export function watchExchange<C>(controller: SyncController<C>) {
  if (!inDesktopApp() && !fromComputer()) return
  let looking = false
  const look = async () => {
    if (looking || document.visibilityState !== 'visible') return
    if (controller.getSnapshot().status.state === 'syncing') return
    looking = true
    try {
      // The computer was out of reach when this device was let in.
      if (!controller.connected && fromComputer()) return await connectExchange(controller)
      const remote = controller.target()?.remote
      if (remote?.host === EXCHANGE && (await remote.head('main')) !== synced)
        await controller.syncNow()
    } catch {
      // Out of reach. The next sync says so.
    } finally {
      looking = false
    }
  }
  setInterval(() => void look(), LOOK_MS)
  document.addEventListener('visibilitychange', () => void look())
}
