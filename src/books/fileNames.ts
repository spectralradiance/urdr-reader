// Titles and authors for files whose own metadata can't be trusted. PDF metadata in
// particular is often junk ("Index", "Microsoft Word - draft3.doc", a scanner's user name),
// while people name their files carefully: "William Gibson - Neuromancer.pdf".

export type FileMeta = { title: string; authors: string[] }

const JUNK_TITLE =
  /\.(docx?|indd|pdf|tex|dvi)\b|^untitled\b|^microsoft word\b|^(index|title|document|book|cover)$/i

/** "Prime Chaos_ Adventures in Chaos Magic (2004)" → "Prime Chaos: Adventures in Chaos Magic" */
export function cleanName(name: string): string {
  return name
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/_ /g, ': ')
    .replace(/[_]+/g, ' ')
    .replace(/\s*\((?:19|20)\d\d\)\s*$/, '')
    .replace(/-PDFDrive-?$/i, '')
    .replace(/^\S+$/, (s) => s.replace(/-/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

const words = (s: string) => s.toLowerCase().match(/\p{L}{4,}/gu) ?? []

/** Does this look like a person's name: one to four capitalised words or initials? */
function looksLikeName(s: string): boolean {
  const parts = s.trim().split(/\s+/)
  return (
    parts.length <= 4 &&
    !/\d|[[\]():]/.test(s) &&
    !/^(the|a|an)$/i.test(parts[0]) &&
    parts.every((p) => /^(\p{Lu}[\p{L}'’.-]*|\p{Lu}\.)$/u.test(p))
  )
}

/** Title and author from a file name: "Author - Title", or "Title - Author" when that's clear. */
export function metaFromFileName(fileName: string): FileMeta {
  const name = cleanName(fileName)
  const parts = name.split(/\s+-\s+/)
  if (parts.length >= 2) {
    const first = parts[0]
    const rest = parts.slice(1).join(' - ')
    if (looksLikeName(first)) return { title: rest, authors: [first] }
    if (parts.length === 2 && looksLikeName(parts[1])) return { title: first, authors: [parts[1]] }
  }
  return { title: name || 'Untitled', authors: [] }
}

/**
 * Prefer the file's own metadata when it looks deliberate (a real title that relates to the
 * file name, or one long enough to be a real title); otherwise go by the file name.
 */
export function chooseMeta(
  fileName: string,
  embedded: { title?: string; authors: string[] },
): FileMeta {
  const fromName = metaFromFileName(fileName)
  const title = embedded.title?.trim()
  if (title && !JUNK_TITLE.test(title)) {
    const nameWords = new Set(words(cleanName(fileName)))
    const related = words(title).some((w) => nameWords.has(w))
    if (related || title.split(/\s+/).length >= 3)
      return {
        title,
        authors: embedded.authors.length ? embedded.authors : fromName.authors,
      }
  }
  return fromName
}
