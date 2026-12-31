import { MemoryRemote, type SyncSaved } from '@norn-apps/git-sync'
import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { Library } from '../library/library.ts'
import { MemoryFileStore } from '../storage/fileStore.ts'
import type { SyncConflict } from './mergeRecords.ts'
import { createSyncController } from './syncController.ts'

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})

const stored = new Map<string, string>()
beforeEach(() => {
  stored.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  })
})

const remote = new MemoryRemote()
const connection = async () => ({
  config: { host: 'github' as const, origin: 'https://github.com', path: 'me/library' },
  remote,
  info: await remote.info(),
})
const hosts = { connect: connection, connectDrive: connection, remoteFor: () => remote }
const open = async () => {
  const library = await Library.open(new MemoryFileStore(), SQL)
  return { library, sync: createSyncController(library, hosts) }
}

const conflict = (title: string): SyncConflict => ({
  path: 'items/1.json',
  title,
  field: 'notes',
  kept: 'mine',
  other: 'theirs',
  otherFrom: 'another device',
})

it('picks up a connection and conflicts saved before the controller was shared', async () => {
  // As the earlier version wrote them, before cloud drives: no `host`.
  const saved: SyncSaved = {
    config: { host: 'github', origin: 'https://github.com', path: 'me/library' },
    branch: 'main',
    repo: { name: 'me/library', webUrl: 'https://example.test/me/library', isPrivate: true },
    base: { commit: null, files: {} },
    lastSynced: '2026-12-30T10:00:00.000Z',
  }
  stored.set('urdr.sync', JSON.stringify(saved))
  stored.set('urdr.sync.token', 'token')
  stored.set('urdr.sync.conflicts', JSON.stringify([conflict('One'), conflict('Two')]))

  const { sync } = await open()
  await sync.load()
  expect(sync.getSnapshot()).toEqual({
    status: { state: 'idle', lastSynced: saved.lastSynced },
    repo: saved.repo,
    conflicts: [conflict('One'), conflict('Two')],
  })
  await sync.syncNow()
  expect(sync.getSnapshot().status.state).toBe('idle')

  const [, two] = sync.getSnapshot().conflicts
  await sync.dismissConflicts((other) => other === two)
  await sync.disconnect()
  expect([...stored.keys()]).not.toContain('urdr.sync')
  expect(stored.has('urdr.sync.token')).toBe(false)
  expect(JSON.parse(stored.get('urdr.sync.conflicts')!)).toEqual([conflict('One')])
})

it('sends an edit after a pause, and what sync itself writes starts nothing', async () => {
  const a = await open()
  const b = await open()
  await a.sync.connect('url', 'token')
  await b.sync.connect('url', 'token')
  vi.useFakeTimers()
  try {
    await a.library.addField({ name: 'Forests' })
    expect(a.sync.waiting).toBe(true)
    await vi.advanceTimersByTimeAsync(3000)
  } finally {
    vi.useRealTimers()
  }
  await vi.waitFor(async () => expect(JSON.stringify(await remote.files())).toContain('Forests'))
  await vi.waitFor(() => expect(a.sync.getSnapshot().status.state).toBe('idle'))

  await b.sync.syncNow()
  expect(JSON.stringify([...(await b.library.readFiles())])).toContain('Forests')
  expect(b.sync.waiting).toBe(false)
})
