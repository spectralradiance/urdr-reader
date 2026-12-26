import { describe, expect, it } from 'vitest'
import { upgradeSettings } from './settings.ts'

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
