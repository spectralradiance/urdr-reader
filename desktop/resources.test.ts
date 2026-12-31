import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openResource } from './resources.ts'

let base: string
let opened: string[]
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'urdr-resources-'))
  opened = []
  await mkdir(join(base, 'resources'))
  await writeFile(join(base, 'resources', 'Wild Geese – Mary Oliver.pdf'), 'x')
  await writeFile(join(base, 'resources', 'run.exe'), 'x')
  await writeFile(join(base, 'outside.pdf'), 'x')
})
afterEach(() => rm(base, { recursive: true }))

const ask = (path: string, init: RequestInit = { method: 'POST', headers: { 'x-urdr': '1' } }) =>
  openResource(join(base, 'resources'), new Request(`http://app${path}`, init), async (p) => {
    opened.push(p)
    return ''
  })

describe('saved resources', () => {
  it('opens a document in the folder', async () => {
    const name = 'Wild Geese – Mary Oliver.pdf'
    expect((await ask(`/resources/${encodeURIComponent(name)}`))!.status).toBe(204)
    expect(opened).toEqual([join(base, 'resources', name)])
  })

  it('gives the reader a document, and says when it changed', async () => {
    const path = `/resources/${encodeURIComponent('Wild Geese – Mary Oliver.pdf')}`
    const headers = { 'x-urdr': '1' }
    const got = (await ask(path, { headers }))!
    expect(await got.text()).toBe('x')
    const asked = (await ask(path, { method: 'HEAD', headers }))!
    expect(asked.headers.get('content-length')).toBe('1')
    expect(asked.headers.get('last-modified')).toBe(got.headers.get('last-modified'))
    expect((await ask(path, {}))!.status).toBe(403)
    expect((await ask('/resources/..%2foutside.pdf', { headers }))!.status).toBe(404)
    expect((await ask(path, { method: 'DELETE', headers }))!.status).toBe(405)
    expect(opened).toEqual([])
  })

  it('plays a recording from any place, and gives the words said in it', async () => {
    await writeFile(join(base, 'resources', 'Talk.mp3'), '0123456789')
    await writeFile(join(base, 'resources', 'Talk - transcript.md.words.json'), '{}')
    const part = (await ask('/resources/Talk.mp3', { headers: { range: 'bytes=4-' } }))!
    expect(part.status).toBe(206)
    expect(part.headers.get('content-type')).toBe('audio/mpeg')
    expect(await part.text()).toBe('456789')
    const headers = { 'x-urdr': '1' }
    expect(await (await ask('/resources', { headers }))!.json()).toEqual(['Talk - transcript.md'])
    expect((await ask('/resources', {}))!.status).toBe(403)
    const words = '/resources/Talk%20-%20transcript.md.words.json'
    expect(await (await ask(words, { headers }))!.text()).toBe('{}')
    expect((await ask(words, {}))!.status).toBe(403)
    expect((await ask(words))!.status).toBe(404)
    expect(opened).toEqual([])
  })

  it('opens nothing else', async () => {
    expect(await ask('/files')).toBeNull()
    expect((await ask('/resources/run.exe', { method: 'POST' }))!.status).toBe(403)
    for (const path of ['run.exe', '..%2foutside.pdf', '..%5coutside.pdf', 'missing.pdf', '%'])
      expect((await ask(`/resources/${path}`))!.status).toBe(404)
    expect(opened).toEqual([])
  })
})
