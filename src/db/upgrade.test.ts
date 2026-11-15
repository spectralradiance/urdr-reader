import 'fake-indexeddb/auto'
import { Dexie } from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'

// Imported after fake-indexeddb so Dexie finds an IndexedDB to use.
const { db } = await import('./db.ts')
const { hashId } = await import('../feeds/text.ts')

afterEach(async () => {
  db.close()
  await Dexie.delete(db.name)
})

describe('the v4 feed engine upgrade', () => {
  it('turns Substack follows into sources and drops the follows table', async () => {
    const old = new Dexie(db.name)
    old.version(1).stores({
      positions: 'bookId, updatedAt',
      shelf: 'bookId, addedAt',
      follows: 'id, source, addedAt',
      settings: 'key',
    })
    old.version(2).stores({ quotes: 'id, bookId, [bookId+chapterIndex], createdAt' })
    await old.open()
    await old.table('follows').bulkAdd([
      {
        id: 'substack:example.substack.com',
        source: 'substack',
        kind: 'publication',
        target: 'https://example.substack.com',
        label: 'Example',
        url: 'https://example.substack.com',
        avatar: 'https://substackcdn.com/icon.png',
        addedAt: 5,
      },
      {
        id: 'bluesky:did:plc:x',
        source: 'bluesky',
        kind: 'author',
        target: 'did:plc:x',
        label: 'Someone',
        url: 'https://bsky.app/profile/x',
        addedAt: 6,
      },
    ])
    old.close()

    await db.open()
    const feedUrl = 'https://example.substack.com/feed'
    expect(await db.sources.toArray()).toEqual([
      {
        id: hashId(feedUrl),
        feedUrl,
        siteUrl: 'https://example.substack.com',
        title: 'Example',
        icon: 'https://substackcdn.com/icon.png',
        tags: [],
        addedAt: 5,
      },
    ])
    expect(db.tables.map((t) => t.name)).not.toContain('follows')
  })
})
