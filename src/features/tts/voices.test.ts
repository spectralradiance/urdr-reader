import { KOKORO_VOICES } from '@norn-apps/speech-kokoro'
import { describe, expect, it } from 'vitest'
import { chooseVoice, isKokoro, kokoroVoicesFor } from './voices.ts'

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

describe('chooseVoice', () => {
  it('uses a chosen Kokoro voice for English text', () => {
    expect(chooseVoice(voices, { lang: 'en-GB', preferred: heart.voiceURI })).toBe(heart)
  })

  it('falls back to a browser voice when Kokoro cannot speak the language', () => {
    expect(chooseVoice(voices, { lang: 'fr', preferred: heart.voiceURI })?.voiceURI).toBe(
      'Hortense',
    )
  })

  it('never picks Kokoro unless it was chosen', () => {
    expect(isKokoro(chooseVoice(voices, { lang: 'en' }))).toBe(false)
    expect(isKokoro(chooseVoice([], { lang: 'en' }))).toBe(false)
  })
})

describe('kokoroVoicesFor', () => {
  it('offers Kokoro for English only', () => {
    expect(kokoroVoicesFor('en').length).toBeGreaterThan(0)
    expect(kokoroVoicesFor('de')).toEqual([])
  })
})
