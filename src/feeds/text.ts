// Small text helpers for feed content, ported from Skuldr's feed engine.

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
}

/** Reduce feed HTML to plain text. React renders the result as text, so it needn't be safe HTML. */
export function toPlainText(html: string | undefined | null, max = 400): string | null {
  if (!html) return null
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code =
          e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : m
      }
      return ENTITIES[e.toLowerCase()] ?? m
    })
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

export function firstImage(html: string | undefined | null): string | null {
  const m = html?.match(/<img[^>]+src=["']([^"']+)["']/i)
  return m ? httpUrl(m[1].replace(/&amp;/g, '&')) : null
}

/** Only http(s) links ever reach an href or src, so feeds can't inject javascript: URLs. */
export function httpUrl(raw: string | undefined | null, base?: string): string | null {
  if (!raw) return null
  try {
    // A literal "&amp;" in a URL is always an escaping mistake (some XML parsers leave it).
    const u = new URL(raw.trim().replace(/&amp;/g, '&'), base)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

/** A short, stable id for a string (53-bit FNV-1a style hash, base 36). */
export function hashId(s: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}
