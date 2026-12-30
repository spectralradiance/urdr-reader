/** One folder with every ebook in it: on the user's own disk, through the desktop app. */
export interface BookFolder {
  list(): Promise<{ name: string; size: number }[]>
  read(name: string): Promise<File>
  write(name: string, data: Blob): Promise<void>
  rename(name: string, to: string): Promise<void>
  /** To the recycle bin. */
  remove(name: string): Promise<void>
}

async function ask(name: string, init?: RequestInit & { headers?: Record<string, string> }) {
  const response = await fetch(`/book-files${name && `/${encodeURIComponent(name)}`}`, {
    ...init,
    headers: { 'x-urdr': '1', ...init?.headers },
  })
  if (!response.ok) throw new Error(`The books folder couldn’t be used: ${await response.text()}`)
  return response
}

/** Served by desktop/books.ts. */
export const desktopBooks: BookFolder = {
  list: async () => (await ask('')).json(),
  read: async (name) => new File([await (await ask(name)).blob()], name),
  write: async (name, data) => void (await ask(name, { method: 'PUT', body: data })),
  rename: async (name, to) =>
    void (await ask(name, {
      method: 'POST',
      headers: { 'x-urdr-name': encodeURIComponent(to) },
    })),
  remove: async (name) => void (await ask(name, { method: 'DELETE' })),
}

/** `Title - Author (epub-0123456789abcdef).epub`: readable, and says which book it is. */
export function bookFileName(id: string, title: string, author?: string): string {
  const plain = (text: string) =>
    text
      .replace(/[\p{Cc}/\\:*?"<>|]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  const label = [title, author]
    .map((t) => plain(t ?? ''))
    .filter(Boolean)
    .join(' - ')
  // Whole characters only, and room for the rest within what every system allows.
  const short = [...label].slice(0, 80).join('').replace(/^\.+/, '').trim() || 'Untitled'
  return `${short} (${id}).${id.split('-')[0]}`
}

const NAMED = /\(((?:epub|pdf|md|txt)-[0-9a-f]{16})\)\.(?:epub|pdf|md|txt)(?:\.part(\d+)of(\d+))?$/

/** The book a file is, from its name, and which part of it. */
export function namedBook(name: string): { id: string; part: number; of: number } | null {
  const m = NAMED.exec(name)
  return m && { id: m[1], part: Number(m[2] ?? 1), of: Number(m[3] ?? 1) }
}

/** The name without its ID, for the importer, which can take a title from it. */
export const withoutId = (name: string) =>
  name.replace(/ \((?:epub|pdf|md|txt)-[0-9a-f]{16}\)(?=\.)/, '').replace(/\.part\d+of\d+$/, '')
