import { prepareChapter } from '../features/reader/content.ts'
import { chapterText, findLine, type ChapterText, type LineSearch } from './findLine.ts'
import { fetchChapter, loadManifest } from './hosted.ts'
import { ensureReflow, reflowManifest } from './pdfReflow.ts'
import type { BookManifest } from './types.ts'

/** The last book searched, so trying other words in it is quick. */
let last: { id: string; chapters: Promise<ChapterText[]> } | null = null

const STARTS_LINE = /^(BR|P|DIV|LI|DD|DT|TR|TD|TH|H[1-6]|BLOCKQUOTE|PRE)$/

/** Where, in an element's text, a new line begins with no space or line break to show it. */
export function lineBreaks(el: Element): Set<number> {
  const out = new Set<number>()
  let at = 0
  const walk = (node: Node) => {
    if (node.nodeType === 3) at += node.nodeValue?.length ?? 0
    const starts = STARTS_LINE.test(node.nodeName)
    if (starts) out.add(at)
    for (const child of node.childNodes) walk(child)
    if (starts) out.add(at)
  }
  for (const child of el.childNodes) walk(child)
  return out
}

async function read(id: string): Promise<ChapterText[]> {
  let book: BookManifest = await loadManifest(id)
  // A PDF's text is laid out as chapters first; saved places in it are in those.
  if (book.pdf) {
    const { reflow, ...rest } = await ensureReflow(id)
    book = reflowManifest({ ...rest, reflow: reflow! })
  }
  const out: ChapterText[] = []
  for (const c of book.chapters) {
    // The same steps the reader takes, so the blocks are the same blocks.
    const html = prepareChapter(
      id,
      await fetchChapter(id, c.file),
      { book: book.title, chapter: c.title },
      {},
    )
    const body = document.implementation.createHTMLDocument('').body
    body.innerHTML = html
    const blocks = [...body.children]
    out.push(
      chapterText(
        c.index,
        c.title,
        blocks.map((el) => el.textContent ?? ''),
        blocks.map(lineBreaks),
      ),
    )
    // Long books take a second or two: let the page breathe between chapters.
    await new Promise((resolve) => setTimeout(resolve))
  }
  return out
}

/** Finds a line in a book on this device, or one of the free books. */
export async function findLineInBook(id: string, text: string): Promise<LineSearch> {
  if (last?.id !== id) {
    const chapters = read(id)
    last = { id, chapters }
    chapters.catch(() => {
      if (last?.chapters === chapters) last = null
    })
  }
  return findLine(await last.chapters, text)
}
