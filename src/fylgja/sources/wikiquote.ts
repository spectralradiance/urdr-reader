import { DAY, createFetcher, defaultCache, type GetJson } from './http.ts'

/**
 * Quotes from Wikiquote, through its public API. Its pages are written by hand, one bullet to a
 * quote with the source in a bullet beneath, under headings for each work; this reads that shape
 * and leaves out what doesn't fit it. The text is CC BY-SA, so every quote keeps a link back.
 */

export type Standing = 'sourced' | 'attributed' | 'disputed' | 'misattributed' | 'about'

export interface FoundQuote {
  text: string
  /** The words in their own language, when `text` is a translation. */
  original?: string
  /** Where Wikiquote says it's from. */
  source?: string
  /** The headings it's under, outermost first, such as "Dune (1965)". */
  headings: string[]
  /** Whose words they are, where that's plain: the page's person, or a name the source gives. */
  speaker?: string
  standing: Standing
  page: string
  url: string
}

const API = 'https://en.wikiquote.org/w/api.php'
export const WIKIQUOTE = {
  name: 'Wikiquote',
  homepage: 'https://en.wikiquote.org/',
  attribution: 'Quotes from Wikiquote, CC BY-SA 4.0',
}

const PAGES = 5
const SKIP =
  /^(external links|see also|references|notes|sources|works|further reading|translations|cast|taglines)$/i

const fold = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")

const words = (s: string) => fold(s).match(/[\p{L}\p{N}']+/gu) ?? []

export function standingOf(heading: string): Standing {
  const h = heading.toLowerCase()
  if (/^(quotes|quotations|comments|quotes and commentary)?\s*about\b/.test(h)) return 'about'
  if (/misattribut|wrongly attributed/.test(h)) return 'misattributed'
  if (/disputed|dubious/.test(h)) return 'disputed'
  if (/attributed|unsourced/.test(h)) return 'attributed'
  return 'sourced'
}

/** An element's words, with line breaks kept, and no footnotes or lists within it. */
function textOf(el: Element, withLists = false): string {
  const copy = el.cloneNode(true) as Element
  const drop = `sup.reference, .mw-editsection, style, script, figure, img, .noprint${withLists ? '' : ', ul, ol, dl'}`
  for (const x of copy.querySelectorAll(drop)) x.remove()
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n')
  for (const p of copy.querySelectorAll('p, dd')) p.append('\n')
  return (copy.textContent ?? '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

const mostlyLatin = (s: string) => {
  const letters = s.match(/\p{L}/gu)?.length ?? 0
  return letters === 0 || (s.match(/\p{Script=Latin}/gu)?.length ?? 0) > letters / 2
}

/** Small words an English sentence can hardly do without, and other languages rarely share. */
const ENGLISH = new Set(
  `the and of to that is it with not for you your are be been this these those we they he she his
  her him their them our us my from which by would have has had were what who when where if but or
  as all one there than then can could should shall must does its into out nothing`.split(/\s+/),
)

const englishness = (s: string) => {
  const all = words(s)
  return all.filter((w) => ENGLISH.has(w)).length / (all.length || 1)
}

/** The same, for the languages Wikiquote most often gives beside their English. */
const OTHER = new Set(
  `et est non sed cum ut quod qui nec atque ad ex sunt che di il della per der das und ist ein eine
  nicht zu den les que des une du est pas el los las es`.split(/\s+/),
)

/** Set all in italics, as Wikiquote sets another language's words. */
const inItalics = (li: Element, own: string) => {
  const set = [...li.children].filter((c) => /^i$/i.test(c.tagName)).map((c) => textOf(c))
  return set.join('').replace(/\W/g, '').length > own.replace(/\W/g, '').length * 0.9
}

/** Whether a bullet's words are in another language, with their English in the note beneath. */
const isTranslated = (li: Element, own: string, note: string) => {
  if (!mostlyLatin(note)) return false
  if (!mostlyLatin(own)) return true
  const mine = englishness(own)
  return (
    mine < 0.15 &&
    englishness(note) > mine + 0.1 &&
    (inItalics(li, own) || words(own).some((w) => OTHER.has(w)))
  )
}

const NAME =
  /^\p{Lu}[\p{L}.'’-]*(?: (?:\p{Lu}[\p{L}.'’-]*|de|du|da|di|la|le|von|van|der|al|ibn|bin|of|the)){0,5}$/u

/** "Quote of the day" pages, which only repeat what's elsewhere. */
const A_DAY =
  /^(january|february|march|april|may|june|july|august|september|october|november|december) \d+$/i

const ADAPTED = /\([^)]*\b(film|series|game|musical|anime)\)$/i

const LOOKS_LIKE_SOURCE = /\d|^(as )?quoted|\b(letter|book|chapter|interview|act|scene|speech)\b/i

/** The quotes on a page, from its HTML. */
export function readPage(root: Element, page: string, ofPerson = false): FoundQuote[] {
  const url = `https://en.wikiquote.org/wiki/${encodeURIComponent(page.replaceAll(' ', '_'))}`
  const out: FoundQuote[] = []
  /** The headings above, by level. */
  let path: { level: number; text: string }[] = []

  /** The last quote, while what follows could still be the rest of it. */
  let open: FoundQuote | undefined

  const add = (text: string, rest: Partial<FoundQuote>) => {
    const headings = path.map((h) => h.text).filter((h) => !/^quot(es|ations)$/i.test(h))
    if (path.some((h) => SKIP.test(h.text))) return
    const standing = path.map((h) => standingOf(h.text)).find((s) => s !== 'sourced') ?? 'sourced'
    const speaker = ofPerson && standing !== 'about' ? page : rest.speaker
    out.push({ text, headings, standing, page, url, ...rest, speaker })
  }

  const bullet = (li: Element) => {
    const own = textOf(li)
    if (!own) {
      // A bullet with nothing in it but another: the source of the lines above.
      if (open && !open.source) open.source = textOf(li, true) || undefined
      open = undefined
      return
    }
    const under = [...li.children]
      .filter((c) => /^(ul|ol|dl)$/i.test(c.tagName))
      .flatMap((list) => [...list.children])
    const notes = under.map((n) => ({ el: n, text: textOf(n) })).filter((n) => n.text)
    // Another language's own words come first, with their English and the source beneath.
    const english =
      notes.find((n) => !LOOKS_LIKE_SOURCE.test(n.text) && isTranslated(li, own, n.text)) ??
      (mostlyLatin(own) ? undefined : notes[0])
    if (english) {
      if (!mostlyLatin(english.text)) return
      const others = [
        ...notes.filter((n) => n !== english),
        ...[...english.el.querySelectorAll('li')].map((x) => ({ text: textOf(x) })),
      ].filter((n) => !/^(alternat|variant|other)/i.test(n.text))
      const source = others.find((n) => LOOKS_LIKE_SOURCE.test(n.text)) ?? others[0]
      add(english.text, { original: own, source: source?.text })
      return
    }
    const from = notes.find((n) => LOOKS_LIKE_SOURCE.test(n.text)) ?? notes[0]
    const link = from?.el.querySelector('a')
    const name = link?.textContent?.trim() ?? ''
    // A name first in the source, and not a title, which would be in italics or quotation marks.
    const speaker =
      NAME.test(name) &&
      !link!.closest('i') &&
      from!.text.startsWith(name) &&
      /^\W*(?:[,;:(]|$)/.test(from!.text.slice(name.length))
        ? name
        : undefined
    const before = out.length
    add(own, { source: from?.text, speaker })
    open = !from && out.length > before ? out.at(-1) : undefined
  }

  const visit = (el: Element) => {
    const heading = /^h[2-6]$/i.test(el.tagName)
      ? el
      : el.classList.contains('mw-heading')
        ? el.querySelector('h2, h3, h4, h5, h6')
        : null
    if (heading) {
      const level = Number(heading.tagName[1])
      open = undefined
      path = [...path.filter((h) => h.level < level), { level, text: textOf(heading) }]
    } else if (/^ul$/i.test(el.tagName)) {
      for (const li of el.children) if (/^li$/i.test(li.tagName)) bullet(li)
    } else if (/^dl$/i.test(el.tagName)) {
      // The rest of a verse begun in the bullet above, or an exchange, a line for each speaker.
      if (open) open.text += `\n${textOf(el, true)}`
      else if (el.children.length > 1) add(textOf(el, true), {})
    } else if (/^(section|blockquote)$/i.test(el.tagName) || el.className === 'poem') {
      for (const child of el.children) visit(child)
    }
  }
  for (const el of root.children) visit(el)
  return out.filter((q) => q.text.length >= 8 && q.text.length <= 3000)
}

const RANK: Record<Standing, number> = {
  sourced: 0,
  attributed: 1,
  disputed: 2,
  misattributed: 3,
  about: 4,
}

/** "The Odyssey (tr. 1900)" and "Odyssey" are both "odyssey". */
export const bare = (s: string) =>
  words(s.replace(/\([^)]*\)/g, ''))
    .join(' ')
    .replace(/^(?:the|an|a) (?=.)/, '')

/**
 * Picks what a search meant. A page's own name brings everything on it; a work's name brings what's
 * under it; otherwise the quote, with where it's from, has to have every word.
 */
export function pickQuotes(all: FoundQuote[], query: string): FoundQuote[] {
  const asked = words(query)
  if (!asked.length) return []
  const name = bare(query)
  const phrase = asked.join(' ')
  const seen = new Set<string>()
  const scored = all.flatMap((q) => {
    const said = ` ${words(q.text).join(' ')} `
    const where = ` ${words([q.source, q.speaker, ...q.headings, q.page].join(' ')).join(' ')} `
    const inWork = q.headings.some((h) => bare(h) === name)
    const whole = said.includes(` ${phrase} `)
    const inText = asked.every((w) => said.includes(` ${w}`))
    let score: number
    if (whole && asked.length > 1) score = 0
    else if (inWork) score = 1
    else if (bare(q.page) === name || (q.speaker === q.page && bare(q.page).endsWith(` ${name}`)))
      score = 2
    else if (inText) score = 3
    else if (asked.every((w) => said.includes(` ${w}`) || where.includes(` ${w}`))) score = 4
    else return []
    // What others say about someone isn't theirs, so it only comes up for its own words.
    if (q.standing === 'about' && (!inText || bare(q.page) === name)) return []
    // A film's lines aren't what someone after a book or its author wants first.
    if (ADAPTED.test(q.page) && score > 0) score = 5
    if (q.standing === 'about') score = 6
    const key = said.replace(/ /g, '').slice(0, 80)
    if (seen.has(key)) return []
    seen.add(key)
    return [{ q, score: score * 10 + RANK[q.standing] }]
  })
  return scored.toSorted((a, b) => a.score - b.score).map(({ q }) => q)
}

const parseHtml = (html: string) => new DOMParser().parseFromString(html, 'text/html')

interface SearchAnswer {
  query?: { pages: { title: string; index: number; categories?: { title: string }[] }[] }
}

const isPerson = (categories: { title: string }[] = []) =>
  categories.some((c) => /(\b(births|deaths)|:Living people)$/.test(c.title))

/** Marks where each page starts, in the one document several are asked for in. */
const mark = (i: number) => `<div class="urdr-page-${i}"></div>`

/**
 * Wikimedia gives a desktop app only ten requests a minute, so a search is two: one for the
 * pages' names and kinds, and one that asks for the text of them all, set out on a single page.
 */
export function createWikiquote(getJson: GetJson, parse: (html: string) => Document = parseHtml) {
  const url = (params: Record<string, string>) =>
    `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })}`

  return {
    async find(query: string, signal?: AbortSignal): Promise<FoundQuote[]> {
      const q = query.trim()
      if (!q) return []
      const options = { ttlMs: 7 * DAY, signal }
      const found = await getJson<SearchAnswer>(
        url({
          action: 'query',
          generator: 'search',
          gsrsearch: q,
          gsrlimit: String(PAGES),
          prop: 'categories',
          clshow: '!hidden',
          cllimit: 'max',
        }),
        options,
      )
      const pages = (found.query?.pages ?? [])
        .filter((p) => !A_DAY.test(p.title))
        .toSorted((a, b) => a.index - b.index)
      if (!pages.length) return []
      const res = await getJson<{ parse: { text: string } }>(
        url({
          action: 'parse',
          prop: 'text',
          contentmodel: 'wikitext',
          text: pages.map((p, i) => `${mark(i)}\n{{:${p.title}}}\n`).join('\n'),
          disableeditsection: '1',
          disabletoc: '1',
          disablelimitreport: '1',
        }),
        options,
      )
      // Split before it's parsed: a page can close more than it opened, and would spill out.
      const parts = res.parse.text.split(/<div class="urdr-page-\d+"><\/div>/).slice(1)
      const all = parts.flatMap((html, i) => {
        const page = pages[i]!
        return readPage(parse(html).body, page.title, isPerson(page.categories))
      })
      return pickQuotes(all, q)
    },
  }
}

export const wikiquote = createWikiquote(
  createFetcher({ source: 'Wikiquote', minIntervalMs: 250, retries: 3, cache: defaultCache() }),
)
