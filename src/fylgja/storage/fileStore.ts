/**
 * The library's source of truth is plain files (docs/PLAN.md, "Storage and sync"). This is
 * the small surface the app needs from a file system, so the browser store (OPFS) and,
 * later, a Git working tree can sit behind the same calls.
 */
export interface FileStore {
  /** File names (not paths) directly inside `dir`; empty if the folder doesn't exist. */
  list(dir: string): Promise<string[]>
  /** The file's text, or null if it doesn't exist. */
  read(path: string): Promise<string | null>
  write(path: string, text: string): Promise<void>
  remove(path: string): Promise<void>
}

function split(path: string) {
  const parts = path.split('/').filter(Boolean)
  const name = parts.pop()
  if (!name) throw new Error(`Not a file path: ${path}`)
  return { dirs: parts, name }
}

const isNotFound = (e: unknown) => e instanceof DOMException && e.name === 'NotFoundError'

/** Keeps files in memory. Used by tests, and as a fallback when the browser has no OPFS. */
export class MemoryFileStore implements FileStore {
  readonly files = new Map<string, string>()

  async list(dir: string) {
    const prefix = dir.replace(/\/*$/, '/')
    return [...this.files.keys()]
      .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
      .map((p) => p.slice(prefix.length))
  }

  async read(path: string) {
    return this.files.get(path) ?? null
  }

  async write(path: string, text: string) {
    this.files.set(path, text)
  }

  async remove(path: string) {
    this.files.delete(path)
  }
}

/** The browser's Origin Private File System: real files, private to this site and device. */
export class OpfsFileStore implements FileStore {
  private readonly root: FileSystemDirectoryHandle

  private constructor(root: FileSystemDirectoryHandle) {
    this.root = root
  }

  static async open(): Promise<OpfsFileStore> {
    return new OpfsFileStore(await navigator.storage.getDirectory())
  }

  private async dir(names: string[], create: boolean) {
    let dir = this.root
    for (const name of names) dir = await dir.getDirectoryHandle(name, { create })
    return dir
  }

  async list(path: string) {
    let dir: FileSystemDirectoryHandle
    try {
      dir = await this.dir(path.split('/').filter(Boolean), false)
    } catch (e) {
      if (isNotFound(e)) return []
      throw e
    }
    const names: string[] = []
    for await (const handle of dir.values()) if (handle.kind === 'file') names.push(handle.name)
    return names
  }

  async read(path: string) {
    const { dirs, name } = split(path)
    try {
      const file = await (await this.dir(dirs, false)).getFileHandle(name)
      return await (await file.getFile()).text()
    } catch (e) {
      if (isNotFound(e)) return null
      throw e
    }
  }

  async write(path: string, text: string) {
    const { dirs, name } = split(path)
    const file = await (await this.dir(dirs, true)).getFileHandle(name, { create: true })
    // The browser writes to a swap file and swaps it in on close, so a crash never leaves
    // half a file.
    const out = await file.createWritable()
    await out.write(text)
    await out.close()
  }

  async remove(path: string) {
    const { dirs, name } = split(path)
    try {
      await (await this.dir(dirs, false)).removeEntry(name)
    } catch (e) {
      if (!isNotFound(e)) throw e
    }
  }
}
