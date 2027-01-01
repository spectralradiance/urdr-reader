import type { FileStore } from './fileStore.ts'

/** The desktop app serves the page from here, and the library folder beside it. */
export const inDesktopApp = () => location.protocol === 'urdr:'

const MOVED = 'urdr.libraryInFolder'
const DIRS = ['fields', 'goals', 'articles', 'readings', 'lists', 'people', 'items']

async function ask(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, headers: { 'x-urdr': '1' } })
  if (!response.ok) throw new Error(`The library folder couldn’t be used: ${await response.text()}`)
  return response
}

const place = async (init?: RequestInit) =>
  (await (await ask('/files', init)).json()) as { folder: string; exists: boolean }

/** A folder on the user's own computer, reached through the desktop app (desktop/library.ts). */
export class FolderFileStore implements FileStore {
  readonly folder: string
  /** A whole folder is fetched at once by `list`; each text is then given out once by `read`. */
  private readonly fetched = new Map<string, Map<string, string>>()

  private constructor(folder: string) {
    this.folder = folder
  }

  /**
   * The first time, copies in what `old` holds. After that a missing folder is an error: starting
   * an empty one would look as if every book was gone.
   */
  static async open(old: () => Promise<FileStore>): Promise<FolderFileStore> {
    const { folder, exists } = await place()
    const store = new FolderFileStore(folder)
    if (localStorage.getItem(MOVED)) {
      if (!exists) throw new Error(`its folder is missing. Put it back at ${folder}`)
      return store
    }
    await place({ method: 'POST' })
    const from = await old()
    for (const dir of DIRS) {
      const there = new Set(await store.list(dir))
      for (const name of await from.list(dir)) {
        const text = there.has(name) ? null : await from.read(`${dir}/${name}`)
        if (text !== null) await store.write(`${dir}/${name}`, text)
      }
    }
    store.fetched.clear()
    localStorage.setItem(MOVED, '1')
    return store
  }

  async list(dir: string) {
    const files = (await (await ask(`/files/${dir}`)).json()) as Record<string, string>
    this.fetched.set(dir, new Map(Object.entries(files)))
    return Object.keys(files)
  }

  async read(path: string) {
    const [dir, name] = path.split('/')
    if (!this.fetched.get(dir)?.has(name)) await this.list(dir)
    const text = this.fetched.get(dir)?.get(name) ?? null
    this.fetched.get(dir)?.delete(name)
    return text
  }

  async write(path: string, text: string) {
    await ask(`/files/${path}`, { method: 'PUT', body: text })
    this.forget(path)
  }

  async remove(path: string) {
    await ask(`/files/${path}`, { method: 'DELETE' })
    this.forget(path)
  }

  private forget(path: string) {
    const [dir, name] = path.split('/')
    this.fetched.get(dir)?.delete(name)
  }
}

/** Where the library folder is, for showing. */
export const libraryFolder = async () => (await place()).folder

export async function showLibraryFolder() {
  await ask('/show-library', { method: 'POST' })
}

/** Opens a copy the user saved in the library's `resources` folder, in the program for it. */
export async function openResource(name: string) {
  await ask(`/resources/${encodeURIComponent(name)}`, { method: 'POST' })
}

export async function showBooksFolder() {
  await ask('/show-books', { method: 'POST' })
}
