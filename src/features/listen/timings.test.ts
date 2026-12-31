import { describe, expect, it } from 'vitest'
import { isTimings, paragraphs, readTranscript, seconds, type TimedWord } from './timings.ts'
import { asMarkdown } from './transcriptText.ts'

describe('readTranscript', () => {
  it('reads WebVTT with voices', () => {
    const t = readTranscript(`WEBVTT

NOTE made by hand

00:01.000 --> 00:03.000
<v Ayana Young>Welcome to For The Wild</v>

intro
00:00:03.000 --> 00:00:04.500 align:start
<v Guest>Thank you &amp; hello</v>
`)
    expect(t.exact).toBe(false)
    expect(t.parts[0].turns).toEqual([
      [0, 'Ayana Young'],
      [5, 'Guest'],
    ])
    expect(t.parts[0].words[0]).toEqual([' Welcome', 1, expect.any(Number)])
    expect(t.parts[0].words[4][2]).toBe(3)
    expect(t.parts[0].words.map((w) => w[0]).join('')).toBe(
      ' Welcome to For The Wild Thank you & hello',
    )
  })

  it('reads SubRip, with names written in it', () => {
    const t = readTranscript(
      '\uFEFF1\r\n00:00:08,000 --> 00:00:11,440\r\nPrentis: Hey everyone.\r\nThis is special\r\n\r\n2\r\n00:00:11,440 --> 00:00:12,000\r\nfor me.\r\n',
    )
    expect(t.parts[0].turns).toEqual([[0, 'Prentis']])
    expect(t.parts[0].words).toHaveLength(7)
    expect(t.parts[0].words[5][1]).toBe(11.44)
  })

  it('reads the namespace’s JSON, with numbers or text for times', () => {
    const t = readTranscript(
      JSON.stringify({
        segments: [
          { speaker: 'A', startTime: '0.24', endTime: '0.5', body: 'Green' },
          { speaker: 'A', startTime: 0.5, endTime: 1, body: 'Dreamer' },
        ],
      }),
    )
    // A word to each line: exact enough to mark them singly.
    expect(t.exact).toBe(true)
    expect(t.parts[0].turns).toEqual([[0, 'A']])
    expect(isTimings(t)).toBe(true)
  })

  it('refuses text with no times', () => {
    expect(() => readTranscript('Hello there.\n\nHow are you?')).toThrow()
  })

  it('reads times', () => {
    expect(['58:28', '01:45:26', '7.5', 3].map(seconds)).toEqual([3508, 6326, 7.5, 3])
  })
})

describe('paragraphs', () => {
  const say = (text: string, from = 0): TimedWord[] =>
    text.split(' ').map((w, i) => [` ${w}`, from + i * 0.4, from + i * 0.4 + 0.3])

  it('begins one for each speaker', () => {
    const words = [...say('How are you?'), ...say('Well, thanks.', 2)]
    const turns: [number, string][] = [
      [0, 'A'],
      [3, 'B'],
    ]
    expect(paragraphs({ words, turns })).toEqual([
      { speaker: 'A', text: 'How are you?' },
      { speaker: 'B', text: 'Well, thanks.' },
    ])
  })

  it('ends a long one with a sentence, but not at “Dr.”', () => {
    const long = Array.from({ length: 112 }, (_, i) => (i === 111 ? 'Dr.' : 'word')).join(' ')
    const [first, second] = paragraphs({ words: say(`${long} Kimmerer came. Then she spoke.`) })
    expect(first.text.endsWith('Dr. Kimmerer came.')).toBe(true)
    expect(second.text).toBe('Then she spoke.')
  })

  it('makes Markdown that says only what was said', () => {
    const text = asMarkdown(
      { v: 1, exact: true, parts: [{ words: say('1. A *star* [sic] <b>') }] },
      { title: 'Song_1', show: 'Show', date: Date.UTC(2026, 0, 5, 12), url: 'https://e.org/a' },
    )
    expect(text).toContain('# Song\\_1')
    expect(text).toContain('*Show, January 5, 2026* ([episode page](<https://e.org/a>))')
    expect(text).toContain('1\\. A \\*star\\* \\[sic\\] \\<b\\>')
  })
})
