import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { db } from '../../db/db.ts'

export type Theme = 'system' | 'light' | 'dark' | 'black'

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

export type ReaderSettings = {
  mode: ReadingMode
  theme: Theme
  palette: Palette
  font: 'literata' | 'garamond' | 'atkinson' | 'inter'
  size: number
  leading: number
  width: number
  justify: boolean
  spread: boolean
  /** Text-to-speech speed, 0.5 to 2. */
  ttsRate: number
  /** voiceURI of the chosen voice; unset means the best match for the text's language. */
  ttsVoice?: string
}

export const DEFAULT_SETTINGS: ReaderSettings = {
  mode: 'scroll',
  theme: 'system',
  palette: 'default',
  font: 'literata',
  size: 19,
  leading: 1.65,
  width: 38,
  justify: false,
  spread: true,
  ttsRate: 1,
}

export const FONTS: Record<ReaderSettings['font'], { label: string; stack: string }> = {
  literata: { label: 'Literata', stack: "'Literata Variable', Georgia, serif" },
  garamond: { label: 'EB Garamond', stack: "'EB Garamond Variable', Garamond, serif" },
  atkinson: { label: 'Atkinson', stack: "'Atkinson Hyperlegible', Verdana, sans-serif" },
  inter: { label: 'Inter', stack: "'Inter Variable', system-ui, sans-serif" },
}

type StoredSettings = Partial<Omit<ReaderSettings, 'theme'>> & { theme?: Theme | 'sepia' }

/** Sepia was a theme of its own before palettes; it's now Parchment in the light theme. */
export function upgradeSettings(stored: StoredSettings = {}): Partial<ReaderSettings> {
  const { theme, ...rest } = stored
  if (theme === 'sepia') return { palette: 'parchment', ...rest, theme: 'light' }
  return theme ? { ...rest, theme } : rest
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
