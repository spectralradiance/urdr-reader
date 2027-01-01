import { inDesktopApp } from '../fylgja/storage/folderFileStore.ts'

export type Section = 'books' | 'music' | 'quotes' | 'feeds' | 'podcasts'

interface Place {
  to: string
  label: string
}

/** Books and music are laid out alike: what's yours first, then ways through it. */
export const BOOK_PAGES: Place[] = [
  { to: '/library', label: 'Your books' },
  { to: '/files', label: 'Read here' },
  { to: '/people', label: 'Authors' },
  { to: '/', label: 'Discover' },
  { to: '/search', label: 'Find books' },
  { to: '/stats', label: 'Year in books' },
  { to: '/lists', label: 'Reading lists' },
  { to: '/topics', label: 'Topics' },
  { to: '/writing', label: 'Writing' },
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

/** The songs are on the user's computer, which a browser page can't reach. */
export const hasMusic = inDesktopApp()

/** Which part of the app an address is in. An album's own page is in Music, as its artist's is. */
export function sectionOf(pathname: string, ofMusic: boolean): Section | null {
  const [, top] = pathname.split('/')
  if (top === 'quotes' || top === 'feeds' || top === 'podcasts' || top === 'music') return top
  if (top === 'settings') return null
  if ((top === 'item' || top === 'person') && ofMusic) return hasMusic ? 'music' : 'books'
  return 'books'
}
