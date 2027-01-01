import Dexie, { type EntityTable } from 'dexie'
import type { FileStore } from './fileStore.ts'

interface Row {
  path: string
  text: string
}

/**
 * The library on a phone or tablet that syncs with the user's computer, which has the files
 * themselves. A tablet takes many seconds to open thousands of small files one after another; its
 * database gives a whole folder of them at once.
 */
export class RecordStore implements FileStore {
  private readonly db: Dexie & { files: EntityTable<Row, 'path'> }
  /** A whole folder is read at once by `list`; each text is then given out once by `read`. */
  private readonly listed = new Map<string, string>()

  private constructor(name: string) {
    this.db = new Dexie(name) as RecordStore['db']
    this.db.version(1).stores({ files: 'path' })
  }

  static async open(name = 'urdr-records'): Promise<RecordStore> {
    const store = new RecordStore(name)
    await store.db.open()
    return store
  }

  async list(dir: string) {
    const prefix = dir.replace(/\/*$/, '/')
    const rows = await this.db.files.where('path').startsWith(prefix).toArray()
    const names: string[] = []
    for (const { path, text } of rows) {
      const name = path.slice(prefix.length)
      if (name.includes('/')) continue
      this.listed.set(path, text)
      names.push(name)
    }
    return names
  }

  async read(path: string) {
    const text = this.listed.get(path)
    this.listed.delete(path)
    return text ?? (await this.db.files.get(path))?.text ?? null
  }

  async write(path: string, text: string) {
    await this.db.files.put({ path, text })
    this.listed.delete(path)
  }

  async remove(path: string) {
    await this.db.files.delete(path)
    this.listed.delete(path)
  }
}
