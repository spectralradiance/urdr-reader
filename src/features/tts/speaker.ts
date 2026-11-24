// There's one speech engine per browser, so there's one Speaker. It and the voice helpers come
// from @norn-apps/speech, shared with Verdandi Writer.

import { Speaker } from '@norn-apps/speech'
import type { Segment } from './segments.ts'

export const speaker = new Speaker<Segment>()
