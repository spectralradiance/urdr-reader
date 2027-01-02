// Kokoro's voices, in a worker so that they never stall the page. The file's name keeps it out of
// what a browser fetches for offline use (pwa/plugin.ts).

import '@norn-apps/speech-kokoro/worker'
import { modelsFrom } from '@norn-apps/speech-listen/local'

// The desktop app has the model in a folder the Norn apps share, and hands it over itself
// (desktop/main.ts). Elsewhere it comes from Hugging Face, and the browser keeps it.
if (self.location.protocol === 'urdr:') modelsFrom('/speech-models/')
