import { hasComputer } from '../fylgja/storage/computer.ts'

export type Section = 'read' | 'listen'
export const SECTION_LABEL: Record<Section, string> = { read: 'Read', listen: 'Listen' }

interface Place {
  to: string
  label: string
}

/** Each part is laid out alike: what's yours first, then ways through it. */
const READ_PAGES: Place[] = [
  { to: '/library', label: 'Catalogue' },
  { to: '/files', label: 'Library' },
  { to: '/people', label: 'Authors' },
  { to: '/add', label: 'Discover' },
  { to: '/stats', label: 'Analytics' },
  { to: '/lists', label: 'Lists' },
  { to: '/quotes', label: 'Quotes' },
  { to: '/feeds', label: 'Feeds' },
]

/** After the views of the music, where there is some. */
const LISTEN_PAGES: Place[] = [
  { to: '/podcasts', label: 'Podcasts' },
  { to: '/sounds', label: 'Background sounds' },
]

export const MUSIC_VIEWS = {
  albums: 'Albums',
  artists: 'Artists',
  songs: 'Songs',
  playlists: 'Playlists',
  bandcamp: 'Bandcamp',
}
export type MusicView = keyof typeof MUSIC_VIEWS

export const musicView = (params: URLSearchParams): MusicView => {
  const asked = params.get('view') ?? ''
  return asked in MUSIC_VIEWS ? (asked as MusicView) : 'albums'
}

/** The songs are on the user's computer, which only it and the devices it let in can reach. */
export const hasMusic = hasComputer()

/** Where each part of the app opens. */
export const SECTION_HOME: Record<Section, string> = {
  read: '/library',
  listen: hasMusic ? '/music' : '/podcasts',
}

/** The pages of a part of the app, and which of them an address is on or under. */
export function pagesOf(
  section: Section,
  pathname: string,
  params: URLSearchParams,
): (Place & { on: boolean })[] {
  const places = (all: Place[]) =>
    all.map((p) => ({ ...p, on: pathname === p.to || pathname.startsWith(`${p.to}/`) }))
  if (section === 'read') return places(READ_PAGES)

  const inMusic = pathname === '/music'
  /** Another view keeps the search and the filters, but leaves the album or genre that's open. */
  const musicUrl = (view: string) => {
    const next = new URLSearchParams(inMusic ? params : undefined)
    for (const name of ['album', 'artist', 'playlist', 'genre']) next.delete(name)
    next.set('view', view)
    return `/music?${next}`
  }
  const views = (Object.keys(MUSIC_VIEWS) as MusicView[]).map((view) => ({
    to: musicUrl(view),
    label: MUSIC_VIEWS[view],
    on: inMusic && musicView(params) === view,
  }))
  return [...(hasMusic ? views : []), ...places(LISTEN_PAGES)]
}

/** Which part of the app an address is in. An album's own page is in Listen, as its artist's is. */
export function sectionOf(pathname: string, ofMusic: boolean): Section | null {
  const [, top] = pathname.split('/')
  if (top === 'settings') return null
  if (top === 'music' || top === 'podcasts' || top === 'sounds') return 'listen'
  if ((top === 'item' || top === 'person') && ofMusic && hasMusic) return 'listen'
  return 'read'
}
