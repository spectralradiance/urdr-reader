import { pickVoice, voicesFor } from '@norn-apps/speech'
import { isKokoroVoice, KOKORO_VOICES, type KokoroVoice } from '@norn-apps/speech-kokoro'

/** A voice of either kind: the browser's own, or a Kokoro voice made on this device. */
export type Voice = SpeechSynthesisVoice | KokoroVoice

export const isKokoro = (voice: Voice | null | undefined): voice is KokoroVoice =>
  Boolean(voice && isKokoroVoice(voice.voiceURI))

/** Kokoro's voices for a language (it speaks English only). */
export const kokoroVoicesFor = (lang?: string): KokoroVoice[] => voicesFor([...KOKORO_VOICES], lang)

/** The voices to choose from for a text. */
export type OfferedVoices = {
  /** The browser's own. */
  browser: SpeechSynthesisVoice[]
  kokoro: KokoroVoice[]
  /** Only favorites are here: any of them may be used without being picked first. */
  onlyFavorites: boolean
}

/**
 * The voices for a language: all of them, or only the favorites. A language with no favorite
 * still gets all of its voices, so that it can be read at all.
 */
export function offerVoices(
  browserVoices: SpeechSynthesisVoice[],
  {
    lang,
    favorites = [],
    favoritesOnly = false,
  }: { lang?: string; favorites?: readonly string[]; favoritesOnly?: boolean } = {},
): OfferedVoices {
  const browser = voicesFor(browserVoices, lang)
  const kokoro = kokoroVoicesFor(lang)
  if (favoritesOnly) {
    const favorite = (voice: Voice) => favorites.includes(voice.voiceURI)
    const mine = { browser: browser.filter(favorite), kokoro: kokoro.filter(favorite) }
    if (mine.browser.length + mine.kokoro.length > 0) return { ...mine, onlyFavorites: true }
  }
  return { browser, kokoro, onlyFavorites: false }
}

/**
 * The voice to read with. A Kokoro voice only when it was chosen or is a favorite (its first use
 * downloads a model) and suits the text's language; otherwise the best of the browser's voices.
 */
export function chooseVoice(
  browserVoices: SpeechSynthesisVoice[],
  offered: OfferedVoices,
  { lang, preferred }: { lang?: string; preferred?: string | null },
): Voice | null {
  const kokoro = offered.kokoro.find((v) => v.voiceURI === preferred)
  if (kokoro) return kokoro
  if (!offered.onlyFavorites) return pickVoice(browserVoices, { lang, preferred })
  return pickVoice(offered.browser, { lang, preferred }) ?? offered.kokoro[0] ?? null
}
