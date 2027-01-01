import { BookOpen, Disc3, Podcast, Quote, Rss, Settings, type LucideIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, type CSSProperties } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useMatch } from 'react-router'
import { useLibrary, useLibraryVersion } from '../fylgja/library/LibraryContext.tsx'
import { SyncIndicator } from '../fylgja/ui/SyncIndicator.tsx'
import { AmbientButton } from '../features/ambient/AmbientButton.tsx'
import { BandcampDock } from '../features/music/BandcampDock.tsx'
import { ListenBar } from '../features/listen/ListenPlayer.tsx'
import { MusicBar, MusicButton } from '../features/music/MusicBar.tsx'
import { useNotesWidth } from '../features/notes/panel.ts'
import { SHELL_TOP, useFocused } from '../features/reader/focus.ts'
import { useAppDark, useSettings } from '../features/reader/settings.ts'
import { SectionNav } from './SectionNav.tsx'
import { hasMusic, sectionOf, type Section } from './sections.ts'
import { NewTabButton, TabStrip } from './TabStrip.tsx'
import { useTabKeeping } from './tabs.ts'
import { useButtonsHeight, useWindowBar } from './windowBar.ts'

/** Around every page: the theme, the tabs' upkeep, and what stays while pages change. */
export function RootLayout() {
  const [settings] = useSettings()
  const dark = useAppDark(settings.theme)
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = dark ? 'dark' : 'light'
    root.dataset.palette = settings.palette
    // The phone's own bar, above an installed app, goes with the page.
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg)
  }, [dark, settings.palette])
  const windowBar = useWindowBar() > 0
  // Before anything is painted, as the header is laid out by it.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-window-bar', windowBar)
  }, [windowBar])
  useTabKeeping()
  return (
    <>
      {/* Before the page, so that a text opened at a place has the last word on it. */}
      <ScrollRestoration />
      <Outlet />
      <BandcampDock />
    </>
  )
}

const NAV: { section: Section; to: string; label: string; icon: LucideIcon }[] = [
  { section: 'books', to: '/library', label: 'Books', icon: BookOpen },
  ...(hasMusic ? [{ section: 'music' as const, to: '/music', label: 'Music', icon: Disc3 }] : []),
  { section: 'quotes', to: '/quotes', label: 'Quotes', icon: Quote },
  { section: 'feeds', to: '/feeds', label: 'Feeds', icon: Rss },
  { section: 'podcasts', to: '/podcasts', label: 'Podcasts', icon: Podcast },
]

/** Which part of the app is open, looking up whether an item or a person belongs to music. */
function useSection() {
  const { pathname } = useLocation()
  const library = useLibrary()
  useLibraryVersion()
  const [, top, id = ''] = pathname.split('/')
  const ofMusic =
    top === 'item'
      ? library.getItem(id)?.type === 'album'
      : top === 'person' &&
        library.getPerson(id) !== undefined &&
        !library.authors().some((a) => a.person.id === id)
  return sectionOf(pathname, ofMusic)
}

export function AppShell() {
  const section = useSection()
  const reading = useMatch('/read/:id/*')?.params.id
  const focused = useFocused()
  const notesWidth = useNotesWidth()
  /** The reader view: the same page, so that the text goes on where it is, and is still read aloud. */
  const alone = reading !== undefined && reading === focused
  // As tall as the header, or as the strip that's left of it in the reader view.
  useButtonsHeight(alone ? 2 : 3.5)
  const beside = reading && !alone ? notesWidth : 0
  return (
    <div
      className={alone ? '' : 'min-h-dvh pb-16 sm:pb-0'}
      // The notes beside a text are as tall as the window.
      style={{ paddingRight: beside, '--beside': `${beside}px` } as CSSProperties}
    >
      {/* Still something to move the window by, which the text doesn't run under. */}
      {alone && <div className="window-drag fixed inset-x-0 top-0 z-20 h-(--window-bar) bg-bg" />}
      {!alone && <Header section={section} beside={beside} />}
      {!alone && <SectionNav section={section} />}
      <main>
        <Outlet />
      </main>
      {!alone && <Footer section={section} />}
    </div>
  )
}

/** `beside` is the width of what's to the right of it. */
function Header({ section, beside }: { section: Section | null; beside: number }) {
  const onMusic = useLocation().pathname === '/music'
  // Electron loses track of where a bar that's sticky can move the window, once the page scrolls.
  const windowBar = useWindowBar() > 0
  return (
    <>
      <header
        id={SHELL_TOP}
        className={`${windowBar ? 'fixed left-0' : 'sticky'} top-0 z-20 border-b border-border bg-bg/85 backdrop-blur-md`}
        style={windowBar ? { right: beside } : undefined}
      >
        <div className="window-drag header-inset flex h-14 items-center gap-6 tight:gap-3">
          <Link to="/" className="flex items-center gap-2 text-fg touch:py-2">
            <BookOpen className="size-6 text-accent" aria-hidden />
            <span className="font-serif text-xl font-semibold tracking-tight tight:max-[27rem]:sr-only">
              Urdr
            </span>
          </Link>
          <nav className="hidden gap-1 sm:flex" aria-label="Main">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                title={n.label}
                aria-current={n.section === section ? 'true' : undefined}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors tight:px-2 touch:py-2.5 ${n.section === section ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}`}
              >
                <n.icon className="hidden size-5 tight:block" aria-hidden />
                <span className="tight:sr-only">{n.label}</span>
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-1">
            {/* The Music page always has the bar. */}
            {hasMusic && !onMusic && <MusicButton />}
            <AmbientButton
              className="rounded-md p-1.5"
              quiet="text-muted hover:text-fg"
              icon="size-4.5"
            />
            <SyncIndicator />
            <NewTabButton className="rounded-md p-1.5 text-muted hover:text-fg" />
            <NavLink
              to="/settings"
              aria-label="Settings"
              title="Settings"
              className={({ isActive }) =>
                `rounded-md p-1.5 ${isActive ? 'text-fg' : 'text-muted hover:text-fg'}`
              }
            >
              <Settings aria-hidden className="size-4.5" />
            </NavLink>
          </div>
        </div>
        <TabStrip />
        {hasMusic && <MusicBar always={onMusic} />}
        <ListenBar />
      </header>
      {/* The room it would take if it were sticky. */}
      {windowBar && <div className="h-[calc(3.5rem+1px+var(--tabs)+var(--music,0px))]" />}
    </>
  )
}

function Footer({ section }: { section: Section | null }) {
  return (
    <>
      <footer className="mx-auto max-w-6xl px-4 py-10 text-xs text-muted">
        Books from{' '}
        <a className="underline" href="https://www.gutenberg.org" target="_blank" rel="noreferrer">
          Project Gutenberg
        </a>
        , public domain in the USA. Check the laws of your country before redistributing.
      </footer>

      {/* Mobile tab bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-bg/95 backdrop-blur-md sm:hidden"
        aria-label="Main"
      >
        {NAV.map(({ section: s, to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            aria-current={s === section ? 'true' : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${s === section ? 'text-accent' : 'text-muted'}`}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </>
  )
}

export function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="font-serif text-3xl">Lost in the labyrinth</h1>
      <p className="mt-3 text-muted">That page doesn't exist.</p>
      <Link to="/" className="mt-6 inline-block text-accent underline">
        Back to Discover
      </Link>
    </div>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-muted" role="status">
      <div className="size-8 animate-spin rounded-full border-2 border-border border-t-accent" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  )
}

export function ErrorNote({ error }: { error: unknown }) {
  // What fetch throws when there's no answer at all, in Chrome, Firefox and Safari.
  const unreachable =
    error instanceof TypeError && /failed to fetch|networkerror|load failed/i.test(error.message)
  const message = error instanceof Error ? error.message : String(error)
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="font-medium">
        {unreachable ? 'This needs a connection' : 'Something went wrong'}
      </p>
      <p className="mt-2 text-sm text-muted">
        {unreachable
          ? 'You’re offline, or the site can’t be reached. Your own books, and chapters you’ve already opened here, can still be read.'
          : message}
      </p>
    </div>
  )
}
