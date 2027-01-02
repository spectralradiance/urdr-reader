// There's one speech engine per browser, so there's one Speaker. It speaks with the browser's
// own voices (Web Speech) or with Kokoro, neural voices made on this device (on the GPU where
// it can), chosen by the voice. The Speaker and the voice helpers come from @norn-apps/speech
// and @norn-apps/speech-kokoro, shared with Verdandi Writer.

import { type SpeechEngine, Speaker, type Utterance, webSpeechEngine } from '@norn-apps/speech'
import {
  KOKORO_ASSETS,
  kokoroEngine,
  type KokoroStatus,
  type KokoroVoice,
} from '@norn-apps/speech-kokoro'
// oxlint-disable-next-line import/default -- Vite's ?worker suffix makes the default export (a Worker constructor)
import KokoroWorker from './worker.ts?worker'
import type { Segment } from './segments.ts'
import { isKokoro, type Voice } from './voices.ts'

// Kokoro's status (downloading, ready, failed), as a tiny store for React.
let kokoroStatus: KokoroStatus = { state: 'idle' }
const statusListeners = new Set<() => void>()
export const kokoroStatusStore = {
  subscribe: (listener: () => void) => {
    statusListeners.add(listener)
    return () => void statusListeners.delete(listener)
  },
  getSnapshot: () => kokoroStatus,
}

export const kokoro = kokoroEngine({
  createWorker: () => new KokoroWorker(),
  // From the top, not the page's own address, which is a book's after a reload there.
  assets: new URL(`/${KOKORO_ASSETS}`, location.origin).href,
  onStatus: (status) => {
    kokoroStatus = status
    for (const listener of statusListeners) listener()
  },
})

/** Passes each sentence to Kokoro or to Web Speech, by its voice. */
export const engine: SpeechEngine<Voice> = {
  speak(utterance, on) {
    if (isKokoro(utterance.voice)) kokoro.speak(utterance as Utterance<KokoroVoice>, on)
    else webSpeechEngine()?.speak(utterance as Utterance<SpeechSynthesisVoice>, on)
  },
  cancel() {
    kokoro.cancel()
    webSpeechEngine()?.cancel()
  },
  prepare(utterance) {
    if (isKokoro(utterance.voice)) kokoro.prepare?.(utterance as Utterance<KokoroVoice>)
  },
}

export const speaker = new Speaker<Segment, Voice>({ engine: () => engine })
