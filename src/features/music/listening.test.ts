import { expect, it } from 'vitest'
import { isPlay, ListeningRecorder, listeningTotals } from './listening.ts'
import type { Listen, Track } from './types.ts'

const song = { path: 'a/1.mp3', title: 'One', artist: 'A', album: 'B', seconds: 100 } as Track
const settle = () => new Promise((r) => setTimeout(r, 0))

function setup(send?: (l: Listen[]) => Promise<unknown>, saved = new Map<string, string>()) {
  let now = 1_000_000
  const sent: Listen[] = []
  const recorder = new ListeningRecorder({
    now: () => now,
    store: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v) },
    send: send ?? (async (l) => sent.push(...l)),
  })
  /** Plays for some seconds, with a sign of it four times in each. */
  const play = (seconds: number) => {
    recorder.heard()
    for (let i = 0; i < seconds * 4; i++) {
      now += 250
      recorder.heard()
    }
  }
  return { recorder, sent, saved, play, pass: (seconds: number) => (now += seconds * 1000) }
}

it('counts what was heard, not pauses or sleep', async () => {
  const { recorder, sent, play, pass } = setup()
  recorder.begin(song)
  play(20)
  recorder.silent()
  pass(600)
  play(10)
  pass(3600) // The computer slept.
  play(5)
  recorder.end()
  await settle()
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ path: 'a/1.mp3', seconds: 35, length: 100 })
})

it('leaves out songs skipped at once, and records each hearing by itself', async () => {
  const { recorder, sent, play } = setup()
  for (const seconds of [2, 60, 100]) {
    recorder.begin(song)
    play(seconds)
  }
  recorder.end()
  await settle()
  expect(sent.map((l) => l.seconds)).toEqual([60, 100])
  expect(new Set(sent.map((l) => l.id)).size).toBe(2)
})

it('keeps a song that closing the app cut off, for the next time', async () => {
  const first = setup()
  first.recorder.begin(song)
  first.play(42)
  const next = setup(undefined, first.saved)
  await settle()
  expect(next.sent.map((l) => l.seconds)).toEqual([40])
  const after = setup(undefined, first.saved)
  await settle()
  expect(after.sent).toEqual([])
})

it('tries again when saving failed', async () => {
  let fail = true
  const sent: Listen[] = []
  const { recorder, play } = setup(async (l) => {
    if (fail) throw new Error('no')
    sent.push(...l)
  })
  recorder.begin(song)
  play(30)
  recorder.end()
  await settle()
  fail = false
  recorder.begin(song)
  play(50)
  recorder.end()
  await settle()
  expect(sent.map((l) => l.seconds)).toEqual([30, 50])
})

it('adds up time and plays', () => {
  const l = (seconds: number, length?: number, at = '2026-01-02') =>
    ({ seconds, length, at }) as Listen
  expect([isPlay(l(49, 100)), isPlay(l(50, 100)), isPlay(l(240, 3000))]).toEqual([
    false,
    true,
    true,
  ])
  expect(listeningTotals([l(50, 100), l(10, 100, '2026-01-01')])).toEqual({
    seconds: 60,
    plays: 1,
    since: '2026-01-01',
  })
})
