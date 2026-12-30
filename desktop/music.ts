import { createReadStream } from 'node:fs'
import { appendFile, mkdir, readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, relative } from 'node:path'
import { Readable } from 'node:stream'
import { parseFile } from 'music-metadata'
import { toAlbums, type Album } from '../src/features/music/collection.ts'
import type { Listen, MusicStatus, SavedMusic, Track } from '../src/features/music/types.ts'
import { replace } from './library.ts'
import { mendNames } from './names.ts'
import { CoverFinder, IMAGES, pictureIn, pictureNear } from './pictures.ts'

/** What Chromium can play. */
const TYPES: Record<string, string> = {
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.oga': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
}
const UNPLAYABLE = new Set(['.aif', '.aiff', '.ape', '.dsf', '.mpc', '.wma', '.wv'])
const LISTENS = 'listening.jsonl'
/** Files whose tags are read at once. */
const READERS = 6

interface Options {
  /** For tests, which don't really go online. */
  covers?: { fetch: typeof fetch; pauseMs: number }
  /** Where the list of songs is kept between runs: app data, since it can be made again. */
  indexFile: string
  /** The folder to offer before the user has chosen one. */
  defaultFolder: string
  /** The user's library folder, for their playlists and favourites. */
  libraryFolder: string
  /** Asks the user for a folder. */
  chooseFolder: () => Promise<string | undefined>
}

interface Index {
  v: 1
  folder: string
  unplayable: number
  tracks: Track[]
}

type Found = Pick<Track, 'path' | 'size' | 'mtime'>

/**
 * The user's music folder. It's only ever read: nothing here renames, tags or removes a song.
 *
 * - GET /music says where the folder is and how a scan is going; POST /music/scan starts one.
 * - POST /music/covers looks online for the pictures of albums that have none.
 * - POST /music/folder lets the user choose another folder.
 * - GET /music/tracks gives every song; /music/file/<path> plays one; /music/cover/<path> is its
 *   album's picture. Only songs a scan found can be reached.
 * - GET and PUT /music/saved are the user's playlists and favourites.
 * - GET /music/listens is everything heard here; POST adds to it. Each is a line of
 *   `listening.jsonl` in the library folder, which is only ever added to.
 */
export class Music {
  private readonly options: Options
  private index: Index | undefined
  private byPath = new Map<string, Track>()
  private loading: Promise<void> | undefined
  private progress = { scanning: false, done: 0, total: 0 }
  private error: string | undefined
  /** The folder to use until the user has chosen one. */
  private offered: string
  private albums: Map<Track, Album> | undefined
  /** By album; found out once, the first time each is shown. */
  private pictures = new Map<string, ReturnType<Music['ownPicture']>>()
  private readonly finder: CoverFinder
  private checking: Promise<unknown> | undefined

  constructor(options: Options) {
    this.options = options
    this.offered = options.defaultFolder
    this.finder = new CoverFinder({
      folder: join(dirname(options.indexFile), 'music-covers'),
      ...options.covers,
    })
  }

  private get folder() {
    return this.index?.folder ?? this.offered
  }

  async serve(request: Request): Promise<Response | null> {
    const { pathname } = new URL(request.url)
    if (
      pathname !== '/music' &&
      !/^\/music\/(tracks|scan|covers|folder|saved|listens|file\/|cover\/)/.test(pathname)
    )
      return null
    // The Music page has this address too, and is what's wanted when the window is loaded again.
    if (pathname === '/music' && request.headers.get('x-urdr') !== '1') return null
    await (this.loading ??= this.load())
    const { method } = request
    try {
      // The page's own <audio> and <img> ask for these, and can't send a header.
      const media = /^\/music\/(file|cover)\/(.+)$/.exec(pathname)
      if (media) {
        const track = this.byPath.get(decodeURIComponent(media[2]))
        if (!track || method !== 'GET') return new Response('Not found', { status: 404 })
        return media[1] === 'file' ? await this.play(track, request) : await this.cover(track)
      }
      if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
      switch (`${method} ${pathname}`) {
        case 'GET /music':
          return Response.json(await this.status())
        case 'GET /music/tracks':
          return Response.json(this.index?.tracks ?? [])
        case 'POST /music/scan':
          void this.scan()
          return Response.json(await this.status())
        case 'POST /music/covers':
          void this.findCovers()
          return Response.json(await this.status())
        case 'POST /music/folder': {
          const folder = this.progress.scanning ? undefined : await this.options.chooseFolder()
          if (folder && folder !== this.index?.folder)
            this.use({ v: 1, folder, unplayable: 0, tracks: [] })
          if (folder) void this.scan()
          return Response.json(await this.status())
        }
        case 'GET /music/saved':
          return Response.json(await this.saved())
        case 'PUT /music/saved':
          await replace(
            this.options.libraryFolder,
            'music.json',
            JSON.stringify(checkSaved(await request.json()), null, 2) + '\n',
          )
          return new Response(null, { status: 204 })
        case 'GET /music/listens':
          return Response.json(await this.listens())
        case 'POST /music/listens': {
          const listens = (await request.json()) as unknown
          if (!Array.isArray(listens) || !listens.every(isListen))
            return new Response('Not a list of songs heard', { status: 400 })
          await mkdir(this.options.libraryFolder, { recursive: true })
          await appendFile(
            join(this.options.libraryFolder, LISTENS),
            listens.map((l) => JSON.stringify(l) + '\n').join(''),
          )
          return new Response(null, { status: 204 })
        }
      }
      return new Response('Method not allowed', { status: 405 })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT')
        return new Response('Not found', { status: 404 })
      console.error('Music:', e)
      return new Response(e instanceof Error ? e.message : String(e), { status: 500 })
    }
  }

  private async status(): Promise<MusicStatus> {
    return {
      folder: this.folder,
      exists: await stat(this.folder).then(
        (s) => s.isDirectory(),
        () => false,
      ),
      known: this.index !== undefined,
      ...this.progress,
      tracks: this.index?.tracks.length ?? 0,
      unplayable: this.index?.unplayable ?? 0,
      error: this.error,
      covers: { ...this.finder.search, looking: this.finder.search.looking || !!this.checking },
    }
  }

  private use(index: Index) {
    const tracks = index.tracks.map(mendNames)
    this.index = { ...index, tracks }
    this.byPath = new Map(tracks.map((t) => [t.path, t]))
    this.albums = undefined
    this.pictures.clear()
  }

  private async load() {
    this.offered = await innerFolder(this.options.defaultFolder)
    try {
      const index = JSON.parse(await readFile(this.options.indexFile, 'utf8')) as Index
      if (index.v === 1 && Array.isArray(index.tracks)) this.use(index)
    } catch {
      // Not made yet, or unreadable: a scan makes it again.
    }
  }

  /** Reads the tags of songs that are new or changed, and drops those that are gone. */
  async scan(): Promise<void> {
    if (this.progress.scanning) return
    this.progress = { scanning: true, done: 0, total: 0 }
    this.error = undefined
    const { folder } = this
    try {
      const { songs, unplayable } = await findSongs(folder)
      this.progress.total = songs.length
      const tracks: (Track | undefined)[] = songs.map((song) => {
        const old = this.byPath.get(song.path)
        return old && old.size === song.size && old.mtime === song.mtime ? old : undefined
      })
      const wanted = songs.flatMap((_, i) => (tracks[i] ? [] : [i]))
      this.progress.done = songs.length - wanted.length
      let next = 0
      const reader = async () => {
        while (next < wanted.length) {
          const i = wanted[next++]
          tracks[i] = await readTrack(folder, songs[i])
          this.progress.done++
        }
      }
      await Promise.all(Array.from({ length: READERS }, reader))
      this.use({ v: 1, folder, unplayable, tracks: tracks as Track[] })
      await mkdir(dirname(this.options.indexFile), { recursive: true })
      await replace(
        dirname(this.options.indexFile),
        basename(this.options.indexFile),
        JSON.stringify(this.index),
      )
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e)
      console.error('Looking through the music folder failed', e)
    } finally {
      this.progress.scanning = false
    }
  }

  private async saved(): Promise<SavedMusic> {
    try {
      return checkSaved(
        JSON.parse(await readFile(join(this.options.libraryFolder, 'music.json'), 'utf8')),
      )
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT')
        return { v: 1, favorites: [], playlists: [] }
      // Saving over a file that can't be read would lose what's in it.
      throw new Error(`music.json couldn’t be read: ${(e as Error).message}`, { cause: e })
    }
  }

  private async listens(): Promise<Listen[]> {
    const text = await readFile(join(this.options.libraryFolder, LISTENS), 'utf8').catch(
      (e: NodeJS.ErrnoException) => {
        if (e.code === 'ENOENT') return ''
        throw e
      },
    )
    const found = new Map<string, Listen>()
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      try {
        const listen: unknown = JSON.parse(line)
        // One sent twice, because the app closed before hearing it was saved, counts once.
        if (isListen(listen)) found.set(listen.id, listen)
      } catch {
        console.warn('Skipped a damaged line in', LISTENS)
      }
    }
    return [...found.values()].toSorted((a, b) => (a.at < b.at ? -1 : 1))
  }

  private async play(track: Track, request: Request): Promise<Response> {
    const path = join(this.folder, track.path)
    const { size } = await stat(path)
    const headers: Record<string, string> = {
      'Content-Type': TYPES[extname(path).toLowerCase()],
      'Accept-Ranges': 'bytes',
    }
    const part = byteRange(request.headers.get('range'), size)
    if (part === 'invalid')
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    const { start, end } = part ?? { start: 0, end: size - 1 }
    headers['Content-Length'] = String(end - start + 1)
    if (part) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
    const body = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream
    return new Response(body, { status: part ? 206 : 200, headers })
  }

  private async cover(track: Track): Promise<Response> {
    const album = this.albumOf(track)
    let picture = this.pictures.get(album.key)
    if (!picture) this.pictures.set(album.key, (picture = this.ownPicture(album)))
    const own = await picture
    const headers = { 'Cache-Control': 'max-age=86400' }
    const file = typeof own === 'string' ? own : own ? undefined : await this.finder.fileFor(album)
    if (file)
      return new Response(new Uint8Array(await readFile(file)), {
        headers: { ...headers, 'Content-Type': IMAGES[extname(file).toLowerCase()] },
      })
    const inside =
      typeof own === 'object' ? await insidePicture(join(this.folder, own.inside)) : undefined
    // Many songs have none, so it's no error; an empty answer has the page draw its own.
    if (!inside)
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
    return new Response(new Uint8Array(inside.data), {
      headers: { ...headers, 'Content-Type': inside.format },
    })
  }

  private albumOf(track: Track): Album {
    if (!this.albums) {
      this.albums = new Map()
      for (const album of toAlbums(this.index?.tracks ?? []))
        for (const t of album.tracks) this.albums.set(t, album)
    }
    return this.albums.get(track)!
  }

  /**
   * An album's picture among the user's files: beside its songs, inside one of them, or in a folder
   * nearby. A path, or the song that holds it.
   */
  private async ownPicture({ tracks }: Album): Promise<string | { inside: string } | undefined> {
    const dir = dirname(join(this.folder, tracks[0].path))
    try {
      const beside = await pictureIn(dir)
      if (beside) return beside
      // A few are enough to tell: an album's songs nearly always have it in all or none.
      const some = tracks.slice(0, 4)
      if (await insidePicture(join(this.folder, some[0].path))) return { inside: some[0].path }
      const near = await pictureNear(dir)
      if (near) return near
      for (const { path } of some.slice(1))
        if (await insidePicture(join(this.folder, path))) return { inside: path }
    } catch {
      // The folder is gone, or can't be read.
    }
    return undefined
  }

  /** Looks online for pictures of the albums that have none among the user's files. */
  async findCovers(): Promise<void> {
    if (this.finder.search.looking || this.progress.scanning) return
    const all = new Set((this.index?.tracks ?? []).map((t) => this.albumOf(t)))
    const without: Album[] = []
    const queue = [...all]
    const reader = async () => {
      for (let album = queue.pop(); album; album = queue.pop())
        if (!(await this.ownPicture(album))) without.push(album)
    }
    this.checking ??= Promise.all(Array.from({ length: READERS }, reader)).finally(
      () => (this.checking = undefined),
    )
    await this.checking
    await this.finder.find(without)
  }
}

async function insidePicture(path: string) {
  try {
    return (await parseFile(path, { duration: false })).common.picture?.[0]
  } catch {
    return undefined
  }
}

/** A single `bytes=` range, null when there's none, or 'invalid' when it's outside the file. */
export function byteRange(
  header: string | null,
  size: number,
): { start: number; end: number } | 'invalid' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!m || (!m[1] && !m[2])) return null
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  return start > end || start >= size ? 'invalid' : { start, end }
}

function isListen(value: unknown): value is Listen {
  const l = value as Listen | null
  return (
    typeof l?.id === 'string' &&
    !Number.isNaN(Date.parse(l.at)) &&
    Number.isFinite(l.seconds) &&
    l.seconds > 0 &&
    [l.path, l.title, l.artist, l.album].every((s) => typeof s === 'string')
  )
}

/** Refuses anything that isn't the user's playlists and favourites. */
function checkSaved(value: unknown): SavedMusic {
  const v = value as SavedMusic
  const strings = (a: unknown): a is string[] =>
    Array.isArray(a) && a.every((s) => typeof s === 'string')
  if (
    v?.v !== 1 ||
    !strings(v.favorites) ||
    !Array.isArray(v.playlists) ||
    !v.playlists.every(
      (p) => typeof p.id === 'string' && typeof p.name === 'string' && strings(p.tracks),
    )
  )
    throw new Error('not a list of playlists')
  return v
}

/** Music kept in a single folder inside the usual one, such as Music\\Collection, is that folder. */
async function innerFolder(folder: string): Promise<string> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => [])
  const seen = entries.filter((e) => !e.name.startsWith('.') && e.name !== 'desktop.ini')
  return seen.length === 1 && seen[0].isDirectory() ? join(folder, seen[0].name) : folder
}

async function findSongs(folder: string): Promise<{ songs: Found[]; unplayable: number }> {
  const songs: Found[] = []
  let unplayable = 0
  const walk = async (dir: string) => {
    const entries = await readdir(dir, { withFileTypes: true })
    const files: string[] = []
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(path).catch((e: unknown) => console.warn('Skipped a folder', path, e))
        continue
      }
      const type = extname(entry.name).toLowerCase()
      if (UNPLAYABLE.has(type)) unplayable++
      else if (entry.isFile() && type in TYPES) files.push(path)
    }
    for (const found of await Promise.all(
      files.map(async (path) => ({ path, s: await stat(path) })),
    ))
      songs.push({
        path: relative(folder, found.path).replaceAll('\\', '/'),
        size: found.s.size,
        mtime: Math.round(found.s.mtimeMs),
      })
  }
  await walk(folder)
  return { songs, unplayable }
}

/** A song with no tags still has a name and a folder, which usually say what it is. */
async function readTrack(folder: string, song: Found): Promise<Track> {
  const parts = song.path.split('/')
  const name = parts.at(-1)!.replace(/\.[^.]+$/, '')
  // "genre/Artist/1999 - Album/03 - Song.mp3"
  const [, year, album] = /^[[(]?(\d{4})[\])]?\s*[-._ ]\s*(.+)$/.exec(parts.at(-2) ?? '') ?? []
  const track: Track = {
    ...song,
    title: name.replace(/^\d{1,3}\s*[-._ ]\s*/, '') || name,
    artist: year ? (parts.at(-3) ?? '') : '',
    album: album ?? parts.at(-2) ?? '',
    track: Number(/^\d{1,3}(?=\s*[-._ ])/.exec(name)?.[0]) || undefined,
    year: Number(year) || undefined,
  }
  try {
    const { common, format } = await parseFile(join(folder, song.path), {
      duration: false,
      skipCovers: true,
    })
    const text = (s: string | undefined) => s?.replaceAll('\0', '').trim() || undefined
    track.title = text(common.title) ?? track.title
    track.artist = text(common.artist) ?? track.artist
    track.albumArtist = text(common.albumArtist)
    track.album = text(common.album) ?? track.album
    track.track = common.trackNumber ?? track.track
    track.disc = common.discNumber
    track.year = common.year ?? track.year
    track.genre = text(common.genres?.[0])
    track.seconds = format.duration ? Math.round(format.duration) : undefined
  } catch {
    // Damaged or unusual tags: the file itself may well still play.
  }
  return track
}
