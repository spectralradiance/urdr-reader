import { useQuery } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react'
import { offsetsToRange } from '../quotes/quotes.ts'
import { useSettings } from '../reader/settings.ts'
import { buildSegments, type Segment } from './segments.ts'
import { loadVoices, pickVoice, speechSupported, voicesFor } from '@norn-apps/speech'
import { speaker } from './speaker.ts'

const HIGHLIGHT = 'urdr-speech'

export type SpeechOptions = {
  /** BCP 47 language of the text, for sentence splitting and the default voice. */
  lang?: string
  /** Shown on the lock screen and in system media controls. */
  title: string
  artist?: string
  /** A new sentence started: keep it on screen, save the position. */
  onSegment?: (segment: Segment) => void
  /** Reached the end of the page (a chapter, an article). */
  onEnd?: () => void
}

/**
 * Text-to-speech over the page in `contentRef`. Rebuilds what to say whenever `html` changes,
 * highlights the sentence being spoken, and exposes play/pause/skip plus voice and speed.
 */
export function useSpeech(
  contentRef: RefObject<HTMLElement | null>,
  html: string,
  options: SpeechOptions,
) {
  const [settings, updateSettings] = useSettings()
  const state = useSyncExternalStore(speaker.subscribe, speaker.getSnapshot)
  /** Block to start at once the next page loads (a chapter change while reading aloud). */
  const pendingBlock = useRef<number | null>(null)
  const { lang, title, artist, onSegment, onEnd } = options

  // Latest callbacks, without restarting anything when they change.
  useLayoutEffect(() => {
    speaker.setEvents({
      onSegment: (seg) => {
        highlight(contentRef.current, seg)
        onSegment?.(seg)
      },
      onEnd,
    })
  }, [contentRef, onSegment, onEnd])

  const voices = useQuery({ queryKey: ['tts-voices'], queryFn: loadVoices, staleTime: Infinity })
  const all = voices.data ?? []
  const voice = pickVoice(all, { lang, preferred: settings.ttsVoice })
  useEffect(() => {
    speaker.configure({ voice, rate: settings.ttsRate, lang })
  }, [voice, settings.ttsRate, lang])

  // New page content: rebuild the segments; continue if a chapter change asked to.
  useEffect(() => {
    const content = contentRef.current
    if (!content || !html) return
    speaker.load(buildSegments(content, lang))
    clearHighlight()
    if (pendingBlock.current !== null) {
      speaker.play(firstAt(pendingBlock.current))
      pendingBlock.current = null
    }
  }, [contentRef, html, lang])

  // Stop talking when the page goes away.
  useEffect(
    () => () => {
      speaker.stop()
      clearHighlight()
    },
    [],
  )

  // Lock screen and headset controls.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.playbackState = state.playing ? 'playing' : 'paused'
    if (!state.playing) return
    ms.metadata = new MediaMetadata({ title, artist: artist ?? 'Urdr' })
    ms.setActionHandler('play', () => speaker.play())
    ms.setActionHandler('pause', () => speaker.stop())
    ms.setActionHandler('previoustrack', () => speaker.skip(-1))
    ms.setActionHandler('nexttrack', () => speaker.skip(1))
  }, [state.playing, title, artist])

  return {
    supported: speechSupported(),
    playing: state.playing,
    error: state.error,
    voices: voicesFor(all, lang),
    voice,
    rate: settings.ttsRate,
    /** Start at the first sentence of `block` (default: where the speaker last was). */
    play: (block?: number) => speaker.play(block === undefined ? undefined : firstAt(block)),
    pause: () => speaker.stop(),
    skip: (delta: number) => speaker.skip(delta),
    /** Stop and remove the highlight. */
    close: () => {
      pendingBlock.current = null
      speaker.stop()
      clearHighlight()
    },
    /** The next page load (a new chapter) starts speaking at `block`. */
    continueOnLoad: (block = 0) => {
      pendingBlock.current = block
    },
    setRate: (rate: number) => {
      speaker.configure({ rate }, { restart: true })
      void updateSettings({ ttsRate: rate })
    },
    setVoice: (uri: string) => {
      speaker.configure({ voice: all.find((v) => v.voiceURI === uri) ?? null }, { restart: true })
      void updateSettings({ ttsVoice: uri })
    },
  }
}

export type Speech = ReturnType<typeof useSpeech>

/** Index of the first segment at or after `block`. */
const firstAt = (block: number) => speaker.findIndex((s) => s.block >= block)

function highlight(content: HTMLElement | null, seg: Segment) {
  if (!content || typeof Highlight === 'undefined' || !CSS.highlights) return
  const range = offsetsToRange(content, {
    start: { block: seg.block, offset: seg.start },
    end: { block: seg.block, offset: seg.end },
  })
  if (range) CSS.highlights.set(HIGHLIGHT, new Highlight(range))
}

function clearHighlight() {
  if (typeof CSS !== 'undefined' && CSS.highlights) CSS.highlights.delete(HIGHLIGHT)
}
