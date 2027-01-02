import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MODEL, Speech } from './speech.ts'

let base: string
let speech: Speech
const visited: string[] = []
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'urdr-speech-'))
  visited.length = 0
  speech = new Speech({
    folder: join(base, 'episodes'),
    modelFolder: join(base, 'model'),
    script: join(base, 'no-such-script.py'),
    resourcesFolder: join(base, 'resources'),
    checkHost: async (url) => {
      visited.push(url.hostname)
      if (url.hostname === 'home.example') throw new Error('That address is not publicly reachable')
    },
    fetch: vi.fn(async (url: URL) =>
      url.pathname === '/inside'
        ? new Response(null, { status: 302, headers: { location: 'http://home.example/x.mp3' } })
        : url.hostname === 'show.example'
          ? new Response(null, { status: 302, headers: { location: 'https://cdn.example/a.mp3' } })
          : new Response('sound', { headers: { 'content-type': 'audio/mpeg' } }),
    ) as unknown as typeof fetch,
  })
})
afterEach(async () => {
  speech.close()
  await rm(base, { recursive: true, maxRetries: 5, retryDelay: 100 })
})

const headers = { 'x-urdr': '1' }
const ask = (path: string, init: RequestInit = { headers }) =>
  speech.serve(new Request(`http://app${path}`, init))
const post = (path: string, body: unknown) =>
  ask(path, { method: 'POST', headers, body: JSON.stringify(body) })
const timings = { v: 1, exact: true, parts: [{ words: [[' Hello', 0, 0.4]] }] }

it('names the version of the model that the script downloads', async () => {
  const script = await readFile(join(import.meta.dirname, 'transcribe.py'), 'utf8')
  const [maker, model, version] = MODEL.split('/')
  expect(script).toContain(`/${maker}/${model}/resolve/${version}/`)
})

describe('making transcripts', () => {
  it('answers only its own paths, and only the app', async () => {
    expect(await ask('/speechless')).toBeNull()
    expect((await ask('/speech', {}))!.status).toBe(403)
    expect((await ask('/speech/..%2fx/words'))!.status).toBe(404)
    expect((await ask('/speech/abc/words'))!.status).toBe(404)
    expect((await post('/speech', { id: 'a', url: 'file:///c:/x' }))!.status).toBe(400)
  })

  it('gives the copy to the player, and removes both', async () => {
    await mkdir(join(base, 'episodes'))
    await writeFile(join(base, 'episodes', 'abc.mp3'), '0123456789')
    await writeFile(join(base, 'episodes', 'abc.words.json'), JSON.stringify(timings))
    const part = (await ask('/speech/abc/audio', { headers: { range: 'bytes=2-4' } }))!
    expect([part.status, await part.text()]).toEqual([206, '234'])
    expect(await (await ask('/speech/abc/words'))!.json()).toEqual(timings)
    expect((await ask('/speech/abc', { method: 'DELETE', headers }))!.status).toBe(204)
    expect(await readdir(join(base, 'episodes'))).toEqual([])
  })

  it('saves the text, the recording and the times to the library, beside what’s there', async () => {
    const body = { name: 'What: Winter?', text: '# Hi', timings, url: 'https://show.example/1' }
    const first = await (await post('/speech/abc/keep', body))!.json()
    expect(visited).toEqual(['show.example', 'cdn.example'])
    expect(first).toEqual({ file: 'What Winter - transcript.md', audio: 'What Winter.mp3' })
    const second = (await (await post('/speech/abc/keep', body))!.json()) as { file: string }
    expect(second.file).toBe('What Winter (2) - transcript.md')
    const words = await readFile(
      join(base, 'resources', 'What Winter - transcript.md.words.json'),
      'utf8',
    )
    expect(JSON.parse(words).parts[0].audio).toBe('What Winter.mp3')
    expect((await post('/speech/abc/keep', { ...body, timings: {} }))!.status).toBe(400)
  })

  it('doesn’t follow a link into the home network', async () => {
    const body = { name: 'x', text: 'x', timings, url: 'https://show.example/inside' }
    const answer = (await post('/speech/abc/keep', body))!
    expect(answer.status).toBe(500)
    expect(await answer.text()).toMatch(/not publicly/)
  })
})
