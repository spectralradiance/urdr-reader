import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { serveFile } from './files.ts'

let dir: string
let root: string
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'urdr-files-'))
  root = join(dir, 'dist')
  await mkdir(root)
  await writeFile(join(root, 'index.html'), 'app')
  await writeFile(join(root, 'a b.mjs'), 'script')
  await writeFile(join(dir, 'secret.json'), 'secret')
})
afterAll(() => rm(dir, { recursive: true }))

describe('the desktop app’s files', () => {
  it('serves files with their type, and the app for its pages', async () => {
    const script = await serveFile(root, '/a%20b.mjs')
    expect(script.headers.get('content-type')).toContain('text/javascript')
    expect(await script.text()).toBe('script')
    for (const page of ['/', '/library', '/item/1'])
      expect(await (await serveFile(root, page)).text()).toBe('app')
  })

  it('says when a file is missing, and never leaves its folder', async () => {
    expect((await serveFile(root, '/none.js')).status).toBe(404)
    for (const path of ['/../secret.json', '/..%2fsecret.json', '/..%5csecret.json'])
      expect((await serveFile(root, path)).status).toBeGreaterThanOrEqual(400)
    expect((await serveFile(root, '/%E0%A4%A')).status).toBe(400)
  })
})
