import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { scaled } from './touch.ts'
import { useLocation, useNavigate, useNavigationType, type NavigateFunction } from 'react-router'
import { inDesktopApp } from '../fylgja/storage/folderFileStore.ts'

/**
 * Tabs in the desktop app; a browser has its own. A tab is an address and how far down it was
 * scrolled. Only the one in front is on the page, and a book reopens where it was left.
 */
export interface Tab {
  id: string
  url: string
  title: string
  y: number
}
interface Tabs {
  tabs: Tab[]
  active: string
}

const KEY = 'urdr.tabs'
export const hasTabs = inDesktopApp()
/** Height of the strip of tabs, below the bar at the top of a page; none while there's one tab. */
export const STRIP = 36

const NAMES: Record<string, string> = {
  '': 'Discover',
  library: 'Your books',
  files: 'Read here',
  people: 'Authors',
  stats: 'Year in books',
  lists: 'Reading lists',
  topics: 'Topics',
  writing: 'Writing',
  search: 'Find books',
  quotes: 'Quotes',
  settings: 'Settings',
  add: 'Add a book',
  import: 'Import',
  feeds: 'Feeds',
  podcasts: 'Podcasts',
  music: 'Music',
}
export const defaultTitle = (url: string) => NAMES[url.split(/[/?#]/)[1] ?? ''] ?? 'Urdr'

/** The page an address is of, without the chapter or the filters. */
const pageOf = (url: string) => url.split(/[?#]/)[0].split('/').slice(0, 3).join('/')

const fresh = (url = '/'): Tab => ({
  id: crypto.randomUUID(),
  url,
  title: defaultTitle(url),
  y: 0,
})

/** Tabs as they are after one is closed; the one beside it comes to the front. */
export function withoutTab({ tabs, active }: Tabs, id: string): Tabs {
  const at = tabs.findIndex((t) => t.id === id)
  if (at < 0) return { tabs, active }
  const left = tabs.filter((t) => t.id !== id)
  if (!left.length) left.push(fresh('/library'))
  return { tabs: left, active: id === active ? left[Math.min(at, left.length - 1)].id : active }
}

class TabStore {
  private state: Tabs = load()
  private readonly listeners = new Set<() => void>()
  /** Which tab each step of the history belongs to, so Back returns to the right one. */
  private readonly owners = new Map<string, string>()
  /** Where to scroll to once the tab just brought to the front has drawn. */
  scrollTo: number | null = null

  readonly subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => void this.listeners.delete(f)
  }
  readonly get = () => this.state

  active(): Tab {
    return this.state.tabs.find((t) => t.id === this.state.active)!
  }

  select(id: string, navigate: NavigateFunction) {
    if (id === this.state.active) return
    const tab = this.state.tabs.find((t) => t.id === id)
    if (!tab) return
    this.leave()
    this.set({ ...this.state, active: id })
    this.scrollTo = tab.y
    void navigate(tab.url)
  }

  /** Opens a tab beside this one; behind it, unless asked for in front. */
  open(url: string, navigate?: NavigateFunction) {
    const tab = fresh(url)
    const at = this.state.tabs.findIndex((t) => t.id === this.state.active) + 1
    this.set({ ...this.state, tabs: this.state.tabs.toSpliced(at, 0, tab) })
    if (navigate) this.select(tab.id, navigate)
  }

  close(id: string, navigate: NavigateFunction) {
    const before = this.state.active
    const next = withoutTab(this.state, id)
    this.set(next)
    if (next.active === before) return
    const tab = this.active()
    this.scrollTo = tab.y
    void navigate(tab.url)
  }

  step(by: 1 | -1, navigate: NavigateFunction) {
    const { tabs, active } = this.state
    const at = tabs.findIndex((t) => t.id === active)
    this.select(tabs[(at + by + tabs.length) % tabs.length].id, navigate)
  }

  /** The page changed, by a link, by Back, or by choosing a tab. */
  arrived(key: string, url: string, back: boolean) {
    const owner = this.owners.get(key)
    let { active } = this.state
    if (back && owner && this.state.tabs.some((t) => t.id === owner)) active = owner
    this.owners.set(key, active)
    this.set({
      active,
      tabs: this.state.tabs.map((t) =>
        t.id === active
          ? { ...t, url, title: pageOf(t.url) === pageOf(url) ? t.title : defaultTitle(url) }
          : t,
      ),
    })
  }

  rename(title: string) {
    if (this.active().title === title) return
    this.change({ title })
  }

  private leave() {
    this.change({ y: Math.round(window.scrollY) })
  }

  private change(patch: Partial<Tab>) {
    const { active } = this.state
    this.set({
      active,
      tabs: this.state.tabs.map((t) => (t.id === active ? { ...t, ...patch } : t)),
    })
  }

  private set(state: Tabs) {
    this.state = state
    if (hasTabs) localStorage.setItem(KEY, JSON.stringify(state))
    for (const f of this.listeners) f()
  }
}

function load(): Tabs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '') as Tabs
    const tabs = saved.tabs.filter(
      (t) => typeof t.id === 'string' && typeof t.title === 'string' && t.url.startsWith('/'),
    )
    if (tabs.length)
      return { tabs, active: tabs.some((t) => t.id === saved.active) ? saved.active : tabs[0].id }
  } catch {
    // None yet.
  }
  const tab = fresh()
  return { tabs: [tab], active: tab.id }
}

export const tabs = new TabStore()
export const useTabs = () => useSyncExternalStore(tabs.subscribe, tabs.get)

/** How much the tabs add below the bar at the top just now. */
export const tabsHeight = () => (hasTabs && tabs.get().tabs.length > 1 ? scaled(STRIP) : 0)
export const useTabsHeight = () => useSyncExternalStore(tabs.subscribe, tabsHeight)

/** Starts on the tab that was in front last time. Runs before the router reads the address. */
export function restoreTab() {
  if (hasTabs && location.pathname === '/') history.replaceState(null, '', tabs.active().url)
}

/** Names the tab after what's on the page. */
export function useTabTitle(title: string | undefined) {
  useEffect(() => {
    if (hasTabs && title) tabs.rename(title)
  }, [title])
}

/** Keeps the tabs level with the page, and gives them their keys and clicks. */
export function useTabKeeping() {
  const location = useLocation()
  const type = useNavigationType()
  const navigate = useNavigate()
  const url = location.pathname + location.search + location.hash
  const height = useTabsHeight()

  // For what stays in place under the bars while its page scrolls.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--tabs', `${height}px`)
  }, [height])

  // A layout effect, so the page's own effects, which name the tab, come after it.
  useLayoutEffect(() => {
    if (!hasTabs) return
    tabs.arrived(location.key, url, type === 'POP')
    const y = tabs.scrollTo
    tabs.scrollTo = null
    // The reader finds its own place.
    if (!y || location.pathname.startsWith('/read/')) return
    let tries = 0
    // Lists fill in a moment after the page appears, and until then there's nowhere to scroll.
    const timer = setInterval(() => {
      window.scrollTo({ top: y, behavior: 'instant' })
      if (Math.abs(window.scrollY - y) < 2 || ++tries > 20) clearInterval(timer)
    }, 50)
    const stop = () => clearInterval(timer)
    window.addEventListener('wheel', stop, { once: true })
    return () => {
      stop()
      window.removeEventListener('wheel', stop)
    }
  }, [location.key, location.pathname, url, type])

  useEffect(() => {
    if (!hasTabs) return
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return
      if (e.key === 't') tabs.open('/library', navigate)
      else if (e.key === 'w') tabs.close(tabs.get().active, navigate)
      else if (e.key === 'Tab') tabs.step(e.shiftKey ? -1 : 1, navigate)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    // Ctrl+click and the middle button open a link in a tab behind this one.
    const onClick = (e: MouseEvent) => {
      if (e.type === 'auxclick' ? e.button !== 1 : !e.ctrlKey) return
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin) return
      if (link.closest('.reader-content')) return
      e.preventDefault()
      e.stopPropagation()
      tabs.open(link.pathname + link.search + link.hash)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('click', onClick, true)
    window.addEventListener('auxclick', onClick, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('auxclick', onClick, true)
    }
  }, [navigate])
}
