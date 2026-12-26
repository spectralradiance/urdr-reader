import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Album } from '../src/features/music/collection.ts'
import { nameKey, sameTitle, titleKeys } from '../src/features/music/merge.ts'
import type { CoverSearch } from '../src/features/music/types.ts'
import { replace } from './library.ts'

export const IMAGES: Record<string, string> = {
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

const NAMES = [/^cover\b/, /^folder\b/, /^front\b/, /front|cover/, /album/]
/** Pictures of the rest of the box, or of the band. */
const NOT_FRONT =
  /\b(back|cd|dis[ck]|inlay|inside|tray|matrix|booklet|banner|label|logo|photo|live|b\d?)\b|small/
/** Folders inside an album's that hold its pictures. */
const PICTURES = /^(covers?|scans?|art(work)?|images?|booklet|front|pics?|pictures?)$/i
/** One disc of an album, whose pictures are often in the folder above. */
const DISC = /^(cd|dis[ck]|side)[ _.-]*(\d+|[ivx]+|[ab])\b/i

/** The likeliest front cover among a folder's files. */
export function pickFront(files: readonly string[]): string | undefined {
  const all = files
    .filter((f) => extname(f).toLowerCase() in IMAGES)
    .map((f) => ({ f, name: f.toLowerCase().replace(/[_-]+/g, ' ') }))
  const fronts = all.filter(({ name }) => !NOT_FRONT.test(name))
  for (const wanted of NAMES) {
    const found = fronts.find(({ name }) => wanted.test(name))
    if (found) return found.f
  }
  return (all.find(({ name }) => name.includes('front')) ?? fronts[0] ?? all[0])?.f
}

export async function pictureIn(dir: string): Promise<string | undefined> {
  const found = pickFront(await readdir(dir))
  return found && join(dir, found)
}

/** For an album with no picture of its own: one in a folder of scans, or above its discs. */
export async function pictureNear(dir: string): Promise<string | undefined> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !PICTURES.test(entry.name)) continue
    const found = await pictureIn(join(dir, entry.name))
    if (found) return found
  }
  const name = dir.split(/[\\/]/).at(-1)!
  return DISC.test(name) ? ((await pictureIn(dirname(dir))) ?? undefined) : undefined
}

interface Known {
  v: 1
  /** By album: the MusicBrainz ID whose picture is kept, or null when there was none. */
  albums: Record<string, { id: string | null; at: string }>
}

interface Options {
  /** App data: everything here can be found again. */
  folder: string
  fetch?: typeof fetch
  /** Between questions; MusicBrainz allows one a second. */
  pauseMs?: number
}

/** An album that had none is asked about again after this. */
const AGAIN = 60 * 24 * 60 * 60 * 1000
/** Albums asked about in one question. */
const TOGETHER = 8
const HEADERS = { 'User-Agent': 'UrdrReader/1.0' }
const LIST = 'covers.json'

interface Group {
  id: string
  title: string
  'primary-type'?: string
  'secondary-types'?: string[]
  'artist-credit'?: { name: string; joinphrase?: string; artist: { name: string } }[]
}

const VARIOUS = /^(various( artists?)?|va)$/i
const quoted = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`

/** An album's name without "(EP)", "[Disc 2]" and the like, as MusicBrainz would have it. */
const plainTitle = (title: string) =>
  title
    .replace(/[([{].*?[)\]}]/g, ' ')
    .replace(/[\s,-]+(ep|lp|ost|(cd|dis[ck])\s*\d*)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim() || title

export function albumId(album: Pick<Album, 'artist' | 'title'>): string | null {
  if (!album.title || /^unknown/i.test(album.artist) || /^unknown/i.test(album.title)) return null
  return `${VARIOUS.test(album.artist) ? 'variousartists' : nameKey(album.artist)}/${titleKeys(album.title)[0]}`
}

/** The answers that really are this album, by this artist, plain albums first. */
export function matching(groups: readonly Group[], album: Pick<Album, 'artist' | 'title'>) {
  const artist = VARIOUS.test(album.artist) ? 'variousartists' : nameKey(album.artist)
  const title = titleKeys(album.title)
  const order = (g: Group) =>
    (titleKeys(g.title)[0] === title[0] ? 0 : 10) +
    (g['primary-type'] === 'Album' ? 0 : g['primary-type'] === 'EP' ? 1 : 2) +
    (g['secondary-types']?.length ? 2 : 0)
  return groups
    .filter((g) => {
      const credits = g['artist-credit'] ?? []
      const names = [
        credits.map((c) => c.name + (c.joinphrase ?? '')).join(''),
        ...credits.flatMap((c) => [c.name, c.artist.name]),
      ]
      return sameTitle(titleKeys(g.title), title) && names.some((n) => nameKey(n) === artist)
    })
    .toSorted((a, b) => order(a) - order(b))
}

/**
 * Pictures for albums that have none among their files, from the Cover Art Archive, which
 * MusicBrainz and the Internet Archive keep for anyone to use. Only albums' and artists' names
 * are sent, and only when the user asks. The pictures are kept in app data, not with the music.
 */
export class CoverFinder {
  private readonly options: Options
  private known: Known = { v: 1, albums: {} }
  private loading: Promise<void> | undefined
  search: CoverSearch = { looking: false, done: 0, total: 0, found: 0 }

  constructor(options: Options) {
    this.options = options
  }

  load() {
    return (this.loading ??= readFile(join(this.options.folder, LIST), 'utf8')
      .then((text) => {
        const known = JSON.parse(text) as Known
        if (known.v === 1 && known.albums) this.known = known
      })
      // Not made yet, or damaged: it can be found again.
      .catch(() => {}))
  }

  /** The kept picture's file. */
  async fileFor(album: Pick<Album, 'artist' | 'title'>): Promise<string | undefined> {
    await this.load()
    const key = albumId(album)
    const id = key && this.known.albums[key]?.id
    return id ? join(this.options.folder, `${id}.jpg`) : undefined
  }

  /** Looks for these a few at a time. What's found is kept as it goes. */
  async find(albums: readonly Album[]): Promise<void> {
    if (this.search.looking) return
    this.search = { looking: true, done: 0, total: 0, found: 0 }
    try {
      await this.load()
      const wanted = new Map<string, Album>()
      for (const album of albums) {
        const key = albumId(album)
        const old = key ? this.known.albums[key] : undefined
        if (key && !old?.id && !(old && Date.now() - Date.parse(old.at) < AGAIN))
          wanted.set(key, album)
      }
      this.search.total = wanted.size
      await mkdir(this.options.folder, { recursive: true })
      const queue = [...wanted]
      while (queue.length) {
        const some = queue.splice(0, TOGETHER)
        const groups = await this.ask(some.map(([, album]) => album))
        // The pictures are on another service, which has no such limit.
        await Promise.all(
          some.map(async ([key, album]) => {
            const id = await this.keepPicture(matching(groups, album))
            this.known.albums[key] = { id, at: new Date().toISOString() }
            this.search.done++
            if (id) this.search.found++
          }),
        )
        await this.save()
      }
    } catch (e) {
      console.error('Looking for covers stopped', e)
      this.search.error = 'MusicBrainz can’t be reached just now. What was found is kept.'
    } finally {
      await this.save().catch((e: unknown) => console.error('Covers weren’t saved', e))
      this.search.looking = false
    }
  }

  private save() {
    return replace(this.options.folder, LIST, JSON.stringify(this.known))
  }

  /**
   * What MusicBrainz has under these names. Several are asked about at once, since it answers only
   * so many questions a second from everyone.
   */
  private async ask(albums: readonly Album[]): Promise<Group[]> {
    const params = new URLSearchParams({
      query: albums
        .map((a) => {
          const artist = VARIOUS.test(a.artist) ? 'Various Artists' : a.artist
          return `(releasegroup:${quoted(plainTitle(a.title))} AND artist:${quoted(artist)})`
        })
        .join(' OR '),
      limit: '100',
      fmt: 'json',
    })
    const [answer] = await Promise.all([
      this.get(`https://musicbrainz.org/ws/2/release-group/?${params}`),
      sleep(this.options.pauseMs ?? 1100),
    ])
    if (!answer) return []
    return ((await answer.json()) as { 'release-groups'?: Group[] })['release-groups'] ?? []
  }

  private async keepPicture(groups: readonly Group[]): Promise<string | null> {
    for (const { id } of groups.slice(0, 3)) {
      const picture = await this.get(`https://coverartarchive.org/release-group/${id}/front-500`)
      if (!picture?.headers.get('content-type')?.startsWith('image/')) continue
      await writeFile(
        join(this.options.folder, `${id}.jpg`),
        Buffer.from(await picture.arrayBuffer()),
      )
      return id
    }
    return null
  }

  /** Null when there's no such thing; both services are often too busy to answer at first. */
  private async get(url: string): Promise<Response | null> {
    let last: unknown
    for (let attempt = 0; attempt < 12; attempt++) {
      if (attempt) await sleep((this.options.pauseMs ?? 1100) * attempt)
      try {
        const response = await (this.options.fetch ?? fetch)(url, {
          headers: HEADERS,
          signal: AbortSignal.timeout(20_000),
        })
        if (response.ok) return response
        if (response.status === 404 || response.status === 400) return null
        last = new Error(`HTTP ${response.status}`)
      } catch (e) {
        last = e
      }
    }
    throw last
  }
}
