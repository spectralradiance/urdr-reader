// Markdown and plain-text files as books: both become a list of blocks (headings and body
// HTML), then chapters split at the headings. Pure apart from `marked`, so it's testable.

import { marked, type Token, type Tokens } from 'marked'
import type { TocEntry } from './types.ts'

export type TextBlock = { heading?: { level: number; text: string }; html: string; words: number }
export type TextMeta = { title?: string; authors: string[]; language?: string }
export type TextChapter = { title: string; html: string; words: number }

const MAX_CHAPTER_WORDS = 12_000
const PART_WORDS = 6_000
/** Sections shorter than this on average are grouped, so an article isn't 50 tiny chapters. */
const MIN_AVERAGE_WORDS = 1_000
const GROUP_WORDS = 2_000

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const countWords = (s: string) => s.match(/\S+/g)?.length ?? 0
const textOf = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&\w+;/g, ' ')

const BOM = String.fromCharCode(0xfeff)

/** UTF-8 when it's valid, else Windows-1252 (older text files). Drops a byte-order mark. */
export function decodeText(data: ArrayBuffer): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    text = new TextDecoder('windows-1252').decode(data)
  }
  return (text.startsWith(BOM) ? text.slice(1) : text).replace(/\r\n?/g, '\n')
}

// ---- Markdown ----

const unquote = (v: string) => v.trim().replace(/^(["'])(.*)\1$/, '$2')

/** YAML-ish front matter: only the simple `key: value` lines we need. */
function frontMatter(md: string): { meta: TextMeta; body: string } {
  const m = /^---\n([\s\S]*?)\n(?:---|\.\.\.)\n/.exec(md)
  const meta: TextMeta = { authors: [] }
  if (!m) return { meta, body: md }
  const lines = m[1].split('\n')
  lines.forEach((line, i) => {
    const kv = /^(\w+):\s*(.*)$/.exec(line)
    if (!kv) return
    const [, key, value] = kv
    const k = key.toLowerCase()
    if (k === 'title' && value) meta.title = unquote(value)
    if ((k === 'lang' || k === 'language') && value) meta.language = unquote(value)
    if (k === 'author' || k === 'authors') {
      if (value.startsWith('['))
        meta.authors = value.slice(1, -1).split(',').map(unquote).filter(Boolean)
      else if (value) meta.authors = [unquote(value)]
      else
        for (const item of lines.slice(i + 1)) {
          const li = /^\s*-\s+(.*)$/.exec(item)
          if (!li) break
          meta.authors.push(unquote(li[1]))
        }
    }
  })
  return { meta, body: md.slice(m[0].length) }
}

const external = (url: string) => /^(https?:|data:image\/|mailto:|#)/i.test(url)

/** Images and links that point at files beside the Markdown can't be found once imported. */
function dropRelative(html: string): string {
  return html
    .replace(/<img\b[^>]*>/gi, (tag) => {
      const src = /\bsrc="([^"]*)"/i.exec(tag)?.[1] ?? ''
      if (external(src)) return tag
      return escapeHtml(/\balt="([^"]*)"/i.exec(tag)?.[1] ?? '')
    })
    .replace(/<a\b([^>]*)\bhref="([^"]*)"([^>]*)>/gi, (tag, pre: string, href: string, post) =>
      external(href) ? tag : `<a${pre}${post}>`,
    )
}

export function markdownBlocks(md: string): { blocks: TextBlock[]; meta: TextMeta } {
  const { meta, body } = frontMatter(md)
  const tokens = marked.lexer(body)
  const render = (list: Token[]) =>
    dropRelative(marked.parser(Object.assign(list, { links: tokens.links })))

  const blocks: TextBlock[] = []
  let pending: Token[] = []
  const flush = () => {
    if (!pending.length) return
    const html = render(pending)
    const words = countWords(textOf(html))
    if (html.trim()) blocks.push({ html, words })
    pending = []
  }
  for (const tok of tokens) {
    if (tok.type === 'heading') {
      flush()
      const h = tok as Tokens.Heading
      const html = render([h]).replace(/^<h\d[^>]*>|<\/h\d>\s*$/g, '')
      blocks.push({
        heading: { level: h.depth, text: textOf(html).replace(/\s+/g, ' ').trim() },
        html,
        words: countWords(textOf(html)),
      })
    } else pending.push(tok)
  }
  flush()

  // A lone top-level heading is the book's title, not a chapter.
  const h1s = blocks.filter((b) => b.heading?.level === 1)
  if (h1s.length === 1 && blocks.indexOf(h1s[0]) <= 1) {
    meta.title ??= h1s[0].heading!.text
    blocks.splice(blocks.indexOf(h1s[0]), 1)
  }
  return { blocks, meta }
}

// ---- Plain text ----

const LANGUAGES: Record<string, string> = {
  english: 'en',
  french: 'fr',
  german: 'de',
  spanish: 'es',
  italian: 'it',
  latin: 'la',
  portuguese: 'pt',
  dutch: 'nl',
  finnish: 'fi',
  swedish: 'sv',
  danish: 'da',
  norwegian: 'no',
  greek: 'el',
  russian: 'ru',
  chinese: 'zh',
  japanese: 'ja',
}

/** Project Gutenberg's header and licence are not the book: keep what's between the markers. */
function stripGutenberg(text: string): { meta: TextMeta; body: string } {
  const meta: TextMeta = { authors: [] }
  const start = /^\*\*\* ?START OF (?:THE|THIS) PROJECT GUTENBERG.*$/im.exec(text)
  if (!start) return { meta, body: text }
  const header = text.slice(0, start.index)
  const field = (name: string) =>
    new RegExp(`^${name}:\\s*(.+(?:\\n {2,}.+)*)`, 'im').exec(header)?.[1].replace(/\s+/g, ' ')
  meta.title = field('Title')
  const author = field('Author')
  if (author) meta.authors = author.split(/\s+and\s+|;\s*/).map((a) => a.trim())
  const lang = field('Language')?.toLowerCase()
  if (lang) meta.language = LANGUAGES[lang] ?? (/^[a-z]{2,3}$/.test(lang) ? lang : undefined)
  let body = text.slice(start.index + start[0].length)
  const end = /^\*\*\* ?END OF (?:THE|THIS) PROJECT GUTENBERG/im.exec(body)
  if (end) body = body.slice(0, end.index)
  return { meta, body }
}

const CHAPTER =
  /^(?:(book|part|volume)|chapter|canto|letter|section|act|scene|stave|prologue|epilogue|preface|introduction)\b[\s\w.:'’-]{0,60}$|^[IVXLCDM]+\.?$/i
const TERMINAL = /[.,;:!?"”’)\]]$/

const headingLike = (g: string[]) => {
  if (g.length !== 1) return false
  const line = g[0].trim()
  if (line.length > 80) return false
  return CHAPTER.test(line) || (!TERMINAL.test(line) && /\p{L}/u.test(line))
}

/** Numbered headings, as in "2. Socrates", "a. Plotinus", "iv. Sources": deeper as they go. */
const outlineLevel = (line: string) =>
  /^\d+[.)]\s/.test(line) ? 2 : /^[ivx]+[.)]\s/.test(line) ? 4 : 3

const quantile = (xs: number[], q: number) =>
  xs.length ? xs.toSorted((a, b) => a - b)[Math.floor((xs.length - 1) * q)] : 0

/**
 * Plain text: paragraphs are separated by blank lines when the text is hard-wrapped (as
 * Gutenberg's is), else each line is one. Headings are short lines on their own, or
 * "Chapter …" lines; verse keeps its line breaks.
 */
export function textBlocks(raw: string): { blocks: TextBlock[]; meta: TextMeta } {
  const { meta, body } = stripGutenberg(raw)
  const lines = body.split('\n')
  const nonEmpty = lines.filter((l) => l.trim())
  const followed = lines.filter((l, i) => l.trim() && lines[i + 1]?.trim()).length
  const width = quantile(
    nonEmpty.map((l) => l.trimEnd().length),
    0.9,
  )
  const wrapped = nonEmpty.length > 0 && followed / nonEmpty.length >= 0.25 && width <= 100

  const groups: string[][] = wrapped
    ? body
        .split(/\n[ \t]*\n/)
        .map((g) => g.split('\n').filter((l) => l.trim()))
        .filter((g) => g.length)
    : nonEmpty.map((l) => [l])
  // Unwrapped text: a blank line before a line ends a list (see below).
  const afterBlank: boolean[] = []
  if (!wrapped) lines.forEach((l, i) => l.trim() && afterBlank.push(i > 0 && !lines[i - 1].trim()))

  const like = groups.map(headingLike)
  // Three or more in a row is a list (a table of contents, say), not headings.
  const inRun = (i: number) => {
    let a = i
    let b = i
    while (a > 0 && like[a - 1] && !afterBlank[a]) a--
    while (b < like.length - 1 && like[b + 1] && !afterBlank[b + 1]) b++
    return b - a + 1 >= 3
  }

  const blocks = groups.map((g, i): TextBlock => {
    const words = countWords(g.join(' '))
    const line = g[0].trim()
    if (like[i] && (CHAPTER.test(line) || !inRun(i))) {
      const level = CHAPTER.exec(line)?.[1] ? 1 : CHAPTER.test(line) ? 2 : outlineLevel(line)
      return { heading: { level, text: line }, html: escapeHtml(line), words }
    }
    const verse =
      wrapped &&
      g.length >= 2 &&
      (Math.max(...g.map((l) => l.trimEnd().length)) < width * 0.8 ||
        g.filter((l) => /^\s{2,}/.test(l)).length >= g.length / 2)
    if (verse)
      return {
        html: `<p class="verse">${g.map((l) => escapeHtml(l.trim())).join('<br>')}</p>`,
        words,
      }
    return { html: `<p>${escapeHtml(g.map((l) => l.trim()).join(' '))}</p>`, words }
  })
  return { blocks, meta }
}

// ---- Chapters ----

/**
 * Split blocks into chapters at the shallowest heading level that occurs more than once.
 * Every heading at or above the level below that gets an anchor in the contents.
 */
export function chapterize(blocks: TextBlock[]): {
  chapters: TextChapter[]
  toc: TocEntry[]
  anchors: Record<string, number>
} {
  const levels = blocks.flatMap((b) => (b.heading ? [b.heading.level] : []))
  const splitLevel = [1, 2, 3, 4, 5, 6].find((l) => levels.filter((x) => x <= l).length >= 2)

  type Range = { title: string; start: number; end: number }
  const starts = blocks.flatMap((b, i) =>
    b.heading && splitLevel !== undefined && b.heading.level <= splitLevel
      ? [{ title: b.heading.text, start: i }]
      : [],
  )
  if (!starts.length || starts[0].start > 0) starts.unshift({ title: '', start: 0 })
  let ranges: Range[] = starts.map((s, i) => ({ ...s, end: starts[i + 1]?.start ?? blocks.length }))

  const sum = (from: number, to: number) => blocks.slice(from, to).reduce((n, b) => n + b.words, 0)
  const bodyWords = (from: number, to: number) =>
    blocks.slice(from, to).reduce((n, b) => n + (b.heading ? 0 : b.words), 0)
  // Near-empty sections (a part's title, an untitled preamble) join what follows.
  ranges = ranges.reduceRight<Range[]>((after, r) => {
    const next = after[0]
    if (!next || bodyWords(r.start, r.end) >= 60) return [r, ...after]
    return [{ title: r.title || next.title, start: r.start, end: next.end }, ...after.slice(1)]
  }, [])
  // Many short sections (an article's): group them.
  const total = sum(0, blocks.length)
  if (ranges.length > 1 && total / ranges.length < MIN_AVERAGE_WORDS)
    ranges = ranges.reduce<Range[]>((out, r) => {
      const last = out.at(-1)
      if (last && sum(last.start, last.end) < GROUP_WORDS) {
        last.end = r.end
        last.title ||= r.title
      } else out.push({ ...r })
      return out
    }, [])
  // Over-long chapters (or a book with no headings at all): split by length.
  ranges = ranges.flatMap((r) => {
    if (sum(r.start, r.end) <= MAX_CHAPTER_WORDS) return [r]
    const parts: Range[] = []
    let start = r.start
    let n = 0
    for (let i = r.start; i < r.end; i++) {
      n += blocks[i].words
      if (n >= PART_WORDS && i + 1 < r.end && sum(i + 1, r.end) > PART_WORDS / 3) {
        parts.push({ title: '', start, end: i + 1 })
        start = i + 1
        n = 0
      }
    }
    parts.push({ title: '', start, end: r.end })
    return parts.map((p, i) => ({
      ...p,
      title: r.title && i > 0 ? `${r.title} (${i + 1})` : r.title,
    }))
  })

  const anchors: Record<string, number> = {}
  const toc: TocEntry[] = []
  const tocDepth = (splitLevel ?? 0) + 1
  // One chapter is the whole text: the book's title says it.
  if (ranges.length === 1) ranges[0].title = ''
  const chapters = ranges.map((r, c) => {
    const html = blocks
      .slice(r.start, r.end)
      .map((b, j) => {
        if (!b.heading) return b.html
        const id = `h-${r.start + j}`
        anchors[id] = c
        if (b.heading.level <= tocDepth)
          toc.push({ title: b.heading.text, level: b.heading.level, chapterIndex: c, anchor: id })
        const tag = `h${Math.min(6, b.heading.level + 1)}`
        return `<${tag} id="${id}">${b.html}</${tag}>`
      })
      .join('\n')
    const title =
      r.title ||
      (ranges.length === 1 ? '' : c === 0 && ranges[1]?.title ? 'Beginning' : `Part ${c + 1}`)
    return { title, html, words: sum(r.start, r.end) }
  })
  // Headings sit at levels 1–6 in the file; the contents want them to start at 1.
  const minLevel = Math.min(...toc.map((e) => e.level))
  for (const e of toc) e.level -= minLevel - 1
  if (!toc.length)
    chapters.forEach((ch, i) => toc.push({ title: ch.title || 'Text', level: 1, chapterIndex: i }))
  return { chapters, toc, anchors }
}
