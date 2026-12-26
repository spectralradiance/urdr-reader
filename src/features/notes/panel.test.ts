import { beforeAll, describe, expect, it, vi } from 'vitest'

beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
})

describe('text going into notes', () => {
  it('quotes a passage line by line, with its place', async () => {
    const { passageNote } = await import('./panel.ts')
    expect(passageNote('one\ntwo', 'Ch. 1')).toBe('> one\n> two\n> (Ch. 1)\n\n')
  })

  it('leaves a blank line after what’s there, and none before the first', async () => {
    const { joinNotes } = await import('./panel.ts')
    expect(joinNotes('', 'new')).toBe('new')
    expect(joinNotes('old\n', 'new')).toBe('old\n\nnew')
  })
})
