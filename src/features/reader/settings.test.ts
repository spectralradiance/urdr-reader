import { describe, expect, it } from 'vitest'
import { switchPdfTheme, upgradeSettings } from './settings.ts'

describe('upgradeSettings', () => {
  it('turns the old sepia theme into light Parchment', () => {
    expect(upgradeSettings({ theme: 'sepia', size: 21 })).toEqual({
      theme: 'light',
      palette: 'parchment',
      size: 21,
    })
  })

  it('turns the old black theme into the dark one', () => {
    expect(upgradeSettings({ theme: 'black', palette: 'slate' })).toEqual({
      theme: 'dark',
      palette: 'slate',
    })
  })

  it('leaves other settings as they are', () => {
    expect(upgradeSettings({ theme: 'dark', palette: 'slate' })).toEqual({
      theme: 'dark',
      palette: 'slate',
    })
    expect(upgradeSettings(undefined)).toEqual({})
  })
})

describe('switchPdfTheme', () => {
  it('goes against the app, then back to following it', () => {
    expect(switchPdfTheme(true, true)).toBe('light')
    expect(switchPdfTheme(false, true)).toBeUndefined()
    expect(switchPdfTheme(false, false)).toBe('dark')
    expect(switchPdfTheme(true, false)).toBeUndefined()
  })
})
