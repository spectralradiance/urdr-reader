import { KOKORO_VOICES } from '@norn-apps/speech-kokoro'
import { describe, expect, it } from 'vitest'
import { chooseVoice, isKokoro, kokoroVoicesFor, offerVoices } from './voices.ts'

const browser = (voiceURI: string, lang: string, isDefault = false) =>
  ({
    voiceURI,
    name: voiceURI,
    lang,
    default: isDefault,
    localService: true,
  }) as SpeechSynthesisVoice

const voices = [browser('Zira', 'en-US', true), browser('Hortense', 'fr-FR')]
const heart = KOKORO_VOICES.find((v) => v.id === 'af_heart')!

type Options = Parameters<typeof offerVoices>[1] & { preferred?: string }
const choose = (from: SpeechSynthesisVoice[], options: Options) =>
  chooseVoice(from, offerVoices(from, options), options)

describe('chooseVoice', () => {
  it('uses a chosen Kokoro voice for English text', () => {
    expect(choose(voices, { lang: 'en-GB', preferred: heart.voiceURI })).toBe(heart)
  })

  it('falls back to a browser voice when Kokoro cannot speak the language', () => {
    expect(choose(voices, { lang: 'fr', preferred: heart.voiceURI })?.voiceURI).toBe('Hortense')
  })

  it('never picks Kokoro unless it was chosen', () => {
    expect(isKokoro(choose(voices, { lang: 'en' }))).toBe(false)
    expect(isKokoro(choose([], { lang: 'en' }))).toBe(false)
  })
})

describe('favorites', () => {
  const david = browser('David', 'en-US')
  const all = [...voices, david]
  const only = (favorites: string[], lang = 'en') =>
    offerVoices(all, { lang, favorites, favoritesOnly: true })

  it('offers only the favorites, of both kinds', () => {
    const offered = only(['David', heart.voiceURI])
    expect(offered.browser).toEqual([david])
    expect(offered.kokoro).toEqual([heart])
  })

  it('offers every voice while the setting is off', () => {
    expect(offerVoices(all, { lang: 'en', favorites: ['David'] }).browser).toHaveLength(2)
  })

  it('offers every voice of a language that has no favorite', () => {
    expect(only(['David'], 'fr')).toMatchObject({ browser: [voices[1]], onlyFavorites: false })
  })

  it('reads with a favorite even when another voice was chosen before', () => {
    const options = { lang: 'en', preferred: 'Zira', favoritesOnly: true }
    expect(choose(all, { ...options, favorites: ['David'] })).toBe(david)
    expect(choose(all, { ...options, favorites: [heart.voiceURI] })).toBe(heart)
    expect(choose(all, { ...options, favorites: ['David', 'Zira'] })?.voiceURI).toBe('Zira')
  })
})

describe('kokoroVoicesFor', () => {
  it('offers Kokoro for English only', () => {
    expect(kokoroVoicesFor('en').length).toBeGreaterThan(0)
    expect(kokoroVoicesFor('de')).toEqual([])
  })
})
