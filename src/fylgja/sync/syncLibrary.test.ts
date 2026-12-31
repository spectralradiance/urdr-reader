import { EMPTY_BASE, MemoryRemote, type SyncBase } from '@norn-apps/git-sync'
import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { Library } from '../library/library.ts'
import type { ResultDetails } from '../sources/provider.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import { syncLibrary } from './syncLibrary.ts'

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})

const book = (id: string, title: string): ResultDetails => ({
  sourceId: id,
  type: 'book',
  title,
  externalIds: { openLibrary: id },
  credits: [],
  subjects: [],
})

/** A repository that lets something happen while a file is on its way from it. */
class SlowRemote extends MemoryRemote {
  onRead: (() => Promise<void>) | null = null
  override async readBlob(...args: Parameters<MemoryRemote['readBlob']>) {
    await this.onRead?.()
    return super.readBlob(...args)
  }
}

async function device(remote: MemoryRemote, prefix: string, startMinute = 0) {
  let n = 0
  let minute = startMinute
  const library = await Library.open(new MemoryFileStore(), SQL, {
    newId: () => `${prefix}-${++n}`,
    now: () => new Date(Date.UTC(2026, 10, 30, 12, minute++)),
  })
  let base: SyncBase = EMPTY_BASE
  const run = async () => {
    const result = await syncLibrary(library, { remote, branch: 'main', base, message: 'Sync' })
    base = result.base
    return result
  }
  return { library, run }
}

/** Two devices with the same book, which the first has since rated. */
async function rated() {
  const remote = new SlowRemote()
  const a = await device(remote, 'a')
  const b = await device(remote, 'b', 30)
  const dune = await a.library.save(book('OL1W', 'Dune'))
  await a.run()
  await b.run()
  await a.library.update(dune.id, { rating: 5 })
  await a.run()
  return { remote, a, b, id: dune.id }
}

const inTime = <T>(work: Promise<T>) =>
  Promise.race([work, new Promise((_, no) => setTimeout(() => no(new Error('Held up')), 500))])

describe('editing during a slow sync', () => {
  it('saves at once, and sends the edit with the next sync', async () => {
    const { remote, a, b, id } = await rated()
    remote.onRead = async () => {
      remote.onRead = null
      await inTime(b.library.save(book('OL2W', 'Emma')))
    }
    await b.run()
    expect(b.library.items().map((i) => i.title)).toContain('Emma')
    expect(b.library.getItem(id)?.rating).toBe(5)

    await b.run()
    await a.run()
    expect(a.library.items().map((i) => i.title)).toContain('Emma')
  })

  it('merges an edit to the very file that was arriving', async () => {
    const { remote, a, b, id } = await rated()
    remote.onRead = async () => {
      remote.onRead = null
      await inTime(b.library.update(id, { notes: 'typed meanwhile' }))
    }
    await b.run()
    expect(b.library.getItem(id)).toMatchObject({ rating: 5, notes: 'typed meanwhile' })
    await a.run()
    expect(a.library.getItem(id)).toMatchObject({ rating: 5, notes: 'typed meanwhile' })
  })

  it('still finishes when that file is edited every time', async () => {
    const { remote, b, id } = await rated()
    const edits: Promise<void>[] = []
    remote.onRead = async () => {
      const edit = b.library.update(id, { notes: `edit ${edits.length}` }).then(() => {})
      edits.push(edit)
      await Promise.race([edit, new Promise((done) => setTimeout(done, 50))])
    }
    await b.run()
    remote.onRead = null
    await Promise.all(edits)
    await b.run()
    expect(b.library.getItem(id)).toMatchObject({
      rating: 5,
      notes: `edit ${edits.length - 1}`,
    })
  })
})
