import { pickVoice, voicesFor } from '@norn-apps/speech'
import { isKokoroVoice, KOKORO_VOICES, type KokoroVoice } from '@norn-apps/speech-kokoro'

/** A voice of either kind: the browser's own, or a Kokoro voice made on this device. */
export type Voice = SpeechSynthesisVoice | KokoroVoice

export const isKokoro = (voice: Voice | null | undefined): voice is KokoroVoice =>
  Boolean(voice && isKokoroVoice(voice.voiceURI))

/** Kokoro's voices for a language (it speaks English only). */
export const kokoroVoicesFor = (lang?: string): KokoroVoice[] => voicesFor([...KOKORO_VOICES], lang)

/**
 * The voice to read with. A Kokoro voice only when it was chosen (its first use downloads a
 * model) and suits the text's language; otherwise the best of the browser's voices.
 */
export function chooseVoice(
  browserVoices: SpeechSynthesisVoice[],
  { lang, preferred }: { lang?: string; preferred?: string | null },
): Voice | null {
  const kokoro = kokoroVoicesFor(lang).find((v) => v.voiceURI === preferred)
  return kokoro ?? pickVoice(browserVoices, { lang, preferred })
}
