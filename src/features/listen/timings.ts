// The words of a recording and when each is said: made on this computer (desktop/speech.ts), or
// given by a podcast. Kept beside a transcript in the library, or with an episode in Dexie.

/** What was said, with the space or mark around it, and the seconds it begins and ends at. */
export type TimedWord = [text: string, start: number, end: number]

export interface Part {
  /** For a recording in the library: its file in `resources`. */
  audio?: string
  title?: string
  words: TimedWord[]
  /** Who begins to speak at which word. */
  turns?: [word: number, name: string][]
}

export interface Timings {
  v: 1
  /** False when only lines were timed, and the words in them are spread evenly. */
  exact: boolean
  /** More than one when a text covers several recordings. */
  parts: Part[]
}

export function isTimings(value: unknown): value is Timings {
  const t = value as Timings | null
  return (
    t?.v === 1 &&
    Array.isArray(t.parts) &&
    t.parts.every(
      (p) =>
        Array.isArray(p.words) &&
        p.words.every(
          (w) => typeof w[0] === 'string' && Number.isFinite(w[1]) && Number.isFinite(w[2]),
        ),
    )
  )
}

interface Cue {
  start: number
  end: number
  text: string
  speaker?: string
}

/** "01:02:03.5", "02:03,5" or plain seconds. */
export function seconds(time: string | number): number {
  return String(time)
    .trim()
    .replace(',', '.')
    .split(':')
    .reduce((sum, part) => sum * 60 + Number(part), 0)
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  nbsp: ' ',
  lrm: '',
  rlm: '',
}
const plain = (text: string) =>
  text
    .replace(/<[^>]*>/g, '')
    .replace(/&(\w+);/g, (all, name: string) => ENTITIES[name] ?? all)
    .replace(/\s+/g, ' ')
    .trim()

const TIMES = /^\s*((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/

/** WebVTT and SubRip, which differ in little but their numbers' commas. */
function captions(text: string): Cue[] {
  const cues: Cue[] = []
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n')
    const at = lines.findIndex((l) => TIMES.test(l))
    if (at < 0) continue
    const [, start, end] = TIMES.exec(lines[at])!
    const said = lines.slice(at + 1).join(' ')
    const voice = /<v(?:\.[^ >]*)?\s+([^>]+)>/.exec(said)?.[1]
    const text = plain(said)
    // SubRip has no way to say who speaks but to write it at the start of a line.
    const named = voice ? null : /^([\p{Lu}][\p{L}.’' -]{1,40}):\s+(.+)$/u.exec(text)
    cues.push({
      start: seconds(start),
      end: seconds(end),
      text: named ? named[2] : text,
      speaker: voice ? plain(voice) : named?.[1],
    })
  }
  return cues
}

/** The Podcast Namespace's JSON transcripts. */
function jsonCues(text: string): Cue[] {
  const { segments } = JSON.parse(text) as {
    segments?: {
      startTime: number | string
      endTime?: number | string
      body: string
      speaker?: string
    }[]
  }
  return (segments ?? []).map((s) => ({
    start: seconds(s.startTime),
    end: seconds(s.endTime ?? s.startTime),
    text: plain(s.body),
    speaker: s.speaker?.trim() || undefined,
  }))
}

/** A podcast's own transcript file, whichever kind it is. Throws when there are no times in it. */
export function readTranscript(file: string): Timings {
  const text = file.trimStart().replace(/^\uFEFF/, '')
  const cues = text.startsWith('{') ? jsonCues(text) : captions(text)
  const words: TimedWord[] = []
  const turns: [number, string][] = []
  /** Shows that give a file for each word can be followed word by word. */
  let single = 0
  let said = 0
  cues.forEach((cue, i) => {
    const list = cue.text.split(' ').filter(Boolean)
    if (!list.length) return
    said++
    if (list.length === 1) single++
    if (cue.speaker && cue.speaker !== turns.at(-1)?.[1]) turns.push([words.length, cue.speaker])
    const next = cues[i + 1]?.start
    const end = cue.end > cue.start ? cue.end : (next ?? cue.start + list.length * 0.4)
    // Long words take longer to say.
    const weights = list.map((w) => w.length + 2)
    const total = weights.reduce((a, b) => a + b, 0)
    let at = cue.start
    list.forEach((w, k) => {
      const until = at + ((end - cue.start) * weights[k]) / total
      words.push([` ${w}`, round(at), round(until)])
      at = until
    })
  })
  if (!words.length) throw new Error('That transcript has no times in it')
  return { v: 1, exact: single > said * 0.9, parts: [{ words, ...(turns.length && { turns }) }] }
}

const round = (n: number) => Math.round(n * 100) / 100

export interface Paragraph {
  speaker?: string
  text: string
}

const SENTENCE_END = /[.?!…]["”’')\]]*$/
const SHORT_FORM = /^(Dr|Mr|Mrs|Ms|St|vs|etc|\p{Lu})\.$/u
/** A paragraph is ended after this many words, or after half of them at a pause. */
const LONG = 110
const PAUSE = 1.2

/** Text to read: a new paragraph for each speaker, and where one grows long. */
export function paragraphs(part: Part): Paragraph[] {
  const out: Paragraph[] = []
  const turns = new Map(part.turns)
  let current: Paragraph | undefined
  let count = 0
  part.words.forEach(([word, start], i) => {
    const before = part.words[i - 1]
    const ended = before && SENTENCE_END.test(before[0]) && !SHORT_FORM.test(before[0].trim())
    const long =
      ended && (count >= LONG || (count >= LONG / 2 && start - before[2] >= PAUSE)) && count > 0
    const speaker = turns.get(i)
    if (!current || speaker || long) {
      current = { ...(speaker && { speaker }), text: '' }
      out.push(current)
      count = 0
    }
    current.text += word
    count++
  })
  for (const p of out) p.text = p.text.replace(/\s+/g, ' ').trim()
  return out.filter((p) => p.text)
}

/** How long it all is, as near as the words tell. */
export const spokenSeconds = (t: Timings) =>
  t.parts.reduce((sum, p) => sum + (p.words.at(-1)?.[2] ?? 0), 0)
