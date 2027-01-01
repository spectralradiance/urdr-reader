import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useSyncExternalStore } from 'react'
import { db } from '../../db/db.ts'

export type Theme = 'system' | 'light' | 'dark'

/** The colours behind the light and dark themes: background, text and accent, for the swatches. */
export const PALETTES = {
  default: {
    label: 'Urdr',
    light: ['#fbfaf7', '#1d1b18', '#8a4b14'],
    dark: ['#15171a', '#e6e2da', '#e0a15e'],
  },
  parchment: {
    label: 'Parchment',
    light: ['#f5eedc', '#3b3226', '#8a4b14'],
    dark: ['#1e1a15', '#e8dfcc', '#e0a15e'],
  },
  slate: {
    label: 'Slate',
    light: ['#eceff4', '#2e3440', '#8a4b14'],
    dark: ['#242933', '#e5e9f0', '#e0a15e'],
  },
  mono: {
    label: 'Mono',
    light: ['#ffffff', '#111111', '#111111'],
    dark: ['#121212', '#eeeeee', '#eeeeee'],
  },
  ink: {
    label: 'Ink',
    light: ['#ffffff', '#000000', '#0000c8'],
    dark: ['#000000', '#ffffff', '#ffd400'],
  },
  blazon: {
    label: 'Blazon',
    light: ['#ffffff', '#14306e', '#1f4fbf'],
    dark: ['#000000', '#e6be5a', '#ffd97a'],
  },
} as const

export type Palette = keyof typeof PALETTES
export type ReadingMode = 'scroll' | 'paged'
export type PageTurn = 'slide' | 'fade' | 'none'
export type Margins = 'narrow' | 'medium' | 'wide'
/** What the line at the foot of a page says. */
export type PageFoot = 'page' | 'time' | 'percent' | 'none'

/** Reading fonts, in the order they're offered. Their files are loaded in src/fonts.ts. */
export const FONTS = {
  literata: { label: 'Literata', kind: 'serif', stack: "'Literata Variable', Georgia, serif" },
  garamond: {
    label: 'EB Garamond',
    kind: 'serif',
    stack: "'EB Garamond Variable', Garamond, serif",
  },
  sourceSerif: {
    label: 'Source Serif',
    kind: 'serif',
    stack: "'Source Serif 4 Variable', Georgia, serif",
  },
  crimson: { label: 'Crimson Pro', kind: 'serif', stack: "'Crimson Pro Variable', Georgia, serif" },
  newsreader: {
    label: 'Newsreader',
    kind: 'serif',
    stack: "'Newsreader Variable', Georgia, serif",
  },
  lora: { label: 'Lora', kind: 'serif', stack: "'Lora Variable', Georgia, serif" },
  merriweather: {
    label: 'Merriweather',
    kind: 'serif',
    stack: "'Merriweather Variable', Georgia, serif",
  },
  vollkorn: { label: 'Vollkorn', kind: 'serif', stack: "'Vollkorn Variable', Georgia, serif" },
  alegreya: { label: 'Alegreya', kind: 'serif', stack: "'Alegreya Variable', Georgia, serif" },
  gentium: { label: 'Gentium', kind: 'serif', stack: "'Gentium Book Plus', Gentium, serif" },
  inter: { label: 'Inter', kind: 'sans', stack: "'Inter Variable', system-ui, sans-serif" },
  sourceSans: {
    label: 'Source Sans',
    kind: 'sans',
    stack: "'Source Sans 3 Variable', system-ui, sans-serif",
  },
  atkinson: {
    label: 'Atkinson',
    kind: 'easy',
    stack: "'Atkinson Hyperlegible', Verdana, sans-serif",
  },
  lexend: { label: 'Lexend', kind: 'easy', stack: "'Lexend Variable', Verdana, sans-serif" },
  openDyslexic: {
    label: 'OpenDyslexic',
    kind: 'easy',
    stack: "'OpenDyslexic', Verdana, sans-serif",
  },
} as const

export type Font = keyof typeof FONTS

export const FONT_KINDS = [
  { kind: 'serif', label: 'Serif' },
  { kind: 'sans', label: 'Sans serif' },
  { kind: 'easy', label: 'Made to be easier to read' },
] as const

export type ReaderSettings = {
  mode: ReadingMode
  /** The same for PDFs, whose pages can be too small to read whole on some screens. */
  pdfMode: ReadingMode
  theme: Theme
  palette: Palette
  /** Light or dark PDF pages, when it isn't as the app is. */
  pdfTheme?: 'light' | 'dark'
  font: Font
  size: number
  leading: number
  width: number
  justify: boolean
  spread: boolean
  pageTurn: PageTurn
  margins: Margins
  foot: PageFoot
  /** Clicking or tapping near the sides of a page turns it. */
  tapToTurn: boolean
  /** Pages take the whole screen, and the bars come when asked for. */
  fullPage: boolean
  /** They've found the bars, and needn't be told where they are. */
  foundBars?: boolean
  /** Text-to-speech speed, 0.5 to 2. */
  ttsRate: number
  /** voiceURI of the chosen voice; unset means the best match for the text's language. */
  ttsVoice?: string
  /** voiceURIs of the voices marked as favorites. */
  ttsFavorites?: string[]
  /** Offer only the favorites when reading aloud. */
  ttsFavoritesOnly?: boolean
}

export const DEFAULT_SETTINGS: ReaderSettings = {
  mode: 'paged',
  pdfMode: 'scroll',
  theme: 'system',
  palette: 'default',
  font: 'literata',
  size: 19,
  leading: 1.65,
  width: 38,
  justify: false,
  spread: true,
  pageTurn: 'slide',
  margins: 'medium',
  foot: 'page',
  tapToTurn: true,
  fullPage: true,
  ttsRate: 1,
}

type StoredSettings = Partial<Omit<ReaderSettings, 'theme'>> & {
  theme?: Theme | 'sepia' | 'black'
}

/**
 * Themes that are gone: Sepia, which is now Parchment in the light theme, and Black, whose place
 * the dark theme takes.
 */
export function upgradeSettings(stored: StoredSettings = {}): Partial<ReaderSettings> {
  const { theme, ...rest } = stored
  if (theme === 'sepia') return { palette: 'parchment', ...rest, theme: 'light' }
  if (theme === 'black') return { ...rest, theme: 'dark' }
  return theme ? { ...rest, theme } : rest
}

/** What to save when PDF pages are switched: nothing once they're as the app is, to follow it. */
export function switchPdfTheme(pdfDark: boolean, appDark: boolean): ReaderSettings['pdfTheme'] {
  if (pdfDark !== appDark) return undefined
  return pdfDark ? 'light' : 'dark'
}

const systemDark = () => matchMedia('(prefers-color-scheme: dark)')

function onSystemTheme(changed: () => void) {
  const query = systemDark()
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}

/** Whether the app is dark now, by its own setting or the system's. */
export function useAppDark(theme: Theme): boolean {
  const system = useSyncExternalStore(onSystemTheme, () => systemDark().matches)
  return theme === 'system' ? system : theme === 'dark'
}

export function useSettings(): [ReaderSettings, (patch: Partial<ReaderSettings>) => void] {
  const stored = useLiveQuery(() => db.settings.get('reader'), [])
  const settings = {
    ...DEFAULT_SETTINGS,
    ...upgradeSettings(stored?.value as StoredSettings | undefined),
  }
  const update = useCallback(
    (patch: Partial<ReaderSettings>) =>
      db.transaction('rw', db.settings, async () => {
        const current = (await db.settings.get('reader'))?.value as StoredSettings | undefined
        await db.settings.put({
          key: 'reader',
          value: { ...upgradeSettings(current), ...patch },
        })
      }),
    [],
  )
  return [settings, update]
}
