import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { SpeechStatus, TranscriptJob } from '../src/features/listen/speechTypes.ts'
import { isTimings } from '../src/features/listen/timings.ts'
import { playFile, TYPES } from './media.ts'

interface Options {
  /** Where an episode's copy and words are kept until they're saved to the library or removed. */
  folder: string
  /** The speech model, which other programs could use too, so it isn't in the app's own data. */
  modelFolder: string
  script: string
  resourcesFolder: string
  /** Refuses addresses on the home network. */
  checkHost: (url: URL) => Promise<void>
  /** For tests. */
  fetch?: typeof fetch
}

/** Whisper large-v3, where the Norn apps keep speech models. `transcribe.py` has the same version. */
export const MODEL = 'Systran/faster-whisper-large-v3/edaa852ec7e145841d8ffdb056a99866b5f0a478'

const ID = /^[\w-]{1,80}$/
const MAX_BYTES = 1_500_000_000
const MAX_HOPS = 6

/**
 * Makes transcripts of podcast episodes on the user's computer, one at a time, with
 * `transcribe.py`. An episode is copied here first and the copy is what's played from then on:
 * shows change the advertisements in an episode, so another copy could have its words elsewhere.
 *
 * - GET /speech says whether it can be done, and what's being made; POST adds an episode.
 * - GET /speech/<id>/words and /speech/<id>/audio give what was made; DELETE /speech/<id> stops
 *   it or removes both.
 * - POST /speech/<id>/keep saves the text, the words' times and the recording among the library's
 *   resources, and answers with the text's name there.
 */
export class Speech {
  private readonly options: Options
  private jobs: (TranscriptJob & { url: string })[] = []
  private working = false
  private child: ChildProcess | undefined
  private stopping: AbortController | undefined
  private uv: Promise<boolean> | undefined

  constructor(options: Options) {
    this.options = options
  }

  async serve(request: Request): Promise<Response | null> {
    const { pathname } = new URL(request.url)
    const m = /^\/speech(?:\/([^/]+)(?:\/(words|audio|keep))?)?$/.exec(pathname)
    if (!m) return null
    const [, id, what] = m
    if (id !== undefined && !ID.test(id)) return new Response('Not found', { status: 404 })
    const { method } = request
    try {
      // The page's own <audio> asks for this, and can't send a header.
      if (id && what === 'audio' && method === 'GET') {
        const path = await this.recording(id)
        return path ? await playFile(path, request) : new Response('Not found', { status: 404 })
      }
      if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
      if (!id && method === 'GET') return Response.json(await this.status())
      if (!id && method === 'POST') return this.add(await request.json())
      if (id && what === 'words' && method === 'GET')
        return new Response(await readFile(this.words(id), 'utf8'), {
          headers: { 'Content-Type': 'application/json' },
        })
      if (id && what === 'keep' && method === 'POST')
        return await this.keep(id, (await request.json()) as unknown)
      if (id && !what && method === 'DELETE') {
        await this.remove(id)
        return new Response(null, { status: 204 })
      }
      return new Response('Method not allowed', { status: 405 })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT')
        return new Response('Not found', { status: 404 })
      return new Response(e instanceof Error ? e.message : String(e), { status: 500 })
    }
  }

  /** The app is closing. */
  close() {
    this.jobs = []
    this.halt()
  }

  private readonly words = (id: string) => join(this.options.folder, `${id}.words.json`)

  private async recording(id: string): Promise<string | undefined> {
    for (const type of Object.keys(TYPES)) {
      const path = join(this.options.folder, id + type)
      if (await isFile(path)) return path
    }
  }

  private async status(): Promise<SpeechStatus> {
    this.uv ??= new Promise((done) =>
      execFile('uv', ['--version'], { windowsHide: true }, (e) => done(!e)),
    )
    const able = await this.uv
    // It may be installed before the next look.
    if (!able) this.uv = undefined
    return {
      able,
      model: await isFile(join(this.options.modelFolder, 'model.bin')),
      jobs: this.jobs.map(({ id, title, stage, done, error }) => ({
        id,
        title,
        stage,
        done,
        error,
      })),
    }
  }

  private add(asked: unknown): Response {
    const { id, url, title } = (asked ?? {}) as Record<string, unknown>
    if (typeof id !== 'string' || !ID.test(id) || typeof url !== 'string' || !/^https?:/.test(url))
      return new Response('Not an episode', { status: 400 })
    const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 400) : '')
    if (!this.jobs.some((j) => j.id === id && j.stage !== 'failed')) {
      this.jobs = this.jobs.filter((j) => j.id !== id)
      this.jobs.push({ id, url, title: text(title), stage: 'waiting', done: 0 })
      void this.work()
    }
    return new Response(null, { status: 202 })
  }

  private async work() {
    if (this.working) return
    this.working = true
    try {
      for (;;) {
        const job = this.jobs.find((j) => j.stage === 'waiting')
        if (!job) break
        try {
          job.stage = 'episode'
          const path = (await this.recording(job.id)) ?? (await this.fetchEpisode(job))
          job.done = 0
          await this.transcribe(job, path)
          job.stage = 'done'
          job.done = 1
        } catch (e) {
          job.stage = 'failed'
          job.error = e instanceof Error ? e.message : String(e)
        }
      }
    } finally {
      this.working = false
    }
  }

  /** Copies an episode here, and answers with where it is. */
  private async fetchEpisode(job: { id: string; url: string; done: number }): Promise<string> {
    await mkdir(this.options.folder, { recursive: true })
    this.stopping = new AbortController()
    let url = new URL(job.url)
    let answer: Response | undefined
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      if (!/^https?:$/.test(url.protocol)) throw new Error('Only web addresses can be fetched')
      await this.options.checkHost(url)
      answer = await (this.options.fetch ?? fetch)(url, {
        redirect: 'manual',
        signal: this.stopping.signal,
      })
      const next = answer.headers.get('location')
      if (answer.status < 300 || answer.status >= 400 || !next) break
      url = new URL(next, url)
      answer = undefined
    }
    if (!answer?.ok || !answer.body)
      throw new Error(`The episode couldn’t be fetched${answer ? ` (HTTP ${answer.status})` : ''}`)
    const total = Number(answer.headers.get('content-length') ?? 0)
    if (total > MAX_BYTES) throw new Error('The episode is too large')
    const said = answer.headers.get('content-type')?.split(';')[0].trim()
    const type =
      [extname(url.pathname).toLowerCase(), extname(new URL(job.url).pathname).toLowerCase()].find(
        (t) => t in TYPES,
      ) ?? (said === 'audio/mp4' || said === 'audio/x-m4a' ? '.m4a' : '.mp3')
    const path = join(this.options.folder, job.id + type)
    let had = 0
    const counted = async function* (chunks: AsyncIterable<Uint8Array>) {
      for await (const chunk of chunks) {
        had += chunk.byteLength
        if (had > MAX_BYTES) throw new Error('The episode is too large')
        if (total) job.done = had / total
        yield chunk
      }
    }
    try {
      await pipeline(
        Readable.fromWeb(answer.body as import('node:stream/web').ReadableStream),
        counted,
        createWriteStream(`${path}.part`),
      )
      await rename(`${path}.part`, path)
    } catch (e) {
      await rm(`${path}.part`, { force: true })
      throw e
    }
    return path
  }

  private transcribe(job: TranscriptJob, path: string): Promise<void> {
    if (!this.jobs.some((j) => j.id === job.id)) throw new Error('Stopped')
    return new Promise((done, failed) => {
      const { script, modelFolder } = this.options
      // No shell, so nothing in a title is ever run.
      const child = spawn(
        'uv',
        ['run', '--no-project', '--script', script, path, this.words(job.id), modelFolder],
        { windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' } },
      )
      this.child = child
      job.stage = 'starting'
      let errors = ''
      let rest = ''
      child.stdout.setEncoding('utf8').on('data', (text: string) => {
        const lines = (rest + text).split('\n')
        rest = lines.pop()!
        for (const line of lines) {
          try {
            const { stage, done } = JSON.parse(line) as Pick<TranscriptJob, 'stage' | 'done'>
            Object.assign(job, { stage, done })
          } catch {
            // Something a library had to say.
          }
        }
      })
      child.stderr
        .setEncoding('utf8')
        .on('data', (text: string) => (errors = (errors + text).slice(-4000)))
      child.on('error', failed)
      child.on('close', (code) => {
        this.child = undefined
        if (code === 0) return done()
        console.error('Transcribing failed:', errors)
        failed(new Error(errors.trim().split('\n').at(-1)?.slice(0, 300) || 'It stopped early'))
      })
    })
  }

  private halt() {
    this.stopping?.abort()
    const { child } = this
    if (!child?.pid) return
    // On Windows, ending uv would leave the program it runs.
    if (process.platform === 'win32')
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
    else child.kill()
  }

  private async remove(id: string) {
    const job = this.jobs.find((j) => j.id === id)
    this.jobs = this.jobs.filter((j) => j.id !== id)
    if (job && !['waiting', 'done', 'failed'].includes(job.stage)) {
      // Its files are let go of a moment after it ends.
      const { child } = this
      const ended = child && new Promise((done) => child.once('close', done))
      this.halt()
      await ended
    }
    await rm(this.words(id), { force: true })
    const audio = await this.recording(id)
    if (audio) await rm(audio, { force: true, maxRetries: 5, retryDelay: 200 })
  }

  private async keep(id: string, asked: unknown): Promise<Response> {
    const { name, text, timings, url } = (asked ?? {}) as Record<string, unknown>
    if (typeof name !== 'string' || typeof text !== 'string' || !isTimings(timings))
      return new Response('Not a transcript', { status: 400 })
    // One whose words the show gave hasn't been copied yet.
    const audio =
      (await this.recording(id)) ??
      (typeof url === 'string' ? await this.fetchEpisode({ id, url, done: 0 }) : undefined)
    const { resourcesFolder } = this.options
    await mkdir(resourcesFolder, { recursive: true })
    const plain =
      name
        .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 110)
        .replace(/[. ]+$/, '') || 'Episode'
    let base = plain
    for (let n = 2; await isFile(join(resourcesFolder, `${base} - transcript.md`)); n++)
      base = `${plain} (${n})`
    const file = `${base} - transcript.md`
    const sound = audio && base + extname(audio)
    if (audio && sound) await copyFile(audio, join(resourcesFolder, sound))
    if (sound)
      await writeFile(
        join(resourcesFolder, `${file}.words.json`),
        JSON.stringify({ ...timings, parts: timings.parts.map((p) => ({ ...p, audio: sound })) }),
      )
    await writeFile(join(resourcesFolder, file), text)
    return Response.json({ file, audio: sound ?? null })
  }
}

const isFile = (path: string) =>
  stat(path).then(
    (s) => s.isFile() && s.size > 0,
    () => false,
  )
