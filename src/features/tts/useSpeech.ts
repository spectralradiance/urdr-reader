import { useQuery } from '@tanstack/react-query'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from 'react'
import { offsetsToRange } from '../quotes/quotes.ts'
import { useSettings } from '../reader/settings.ts'
import { blockOffset, buildSegments, segmentsFrom, type Segment } from './segments.ts'
import { loadVoices, speechSupported } from '@norn-apps/speech'
import { kokoro, kokoroStatusStore, speaker } from './speaker.ts'
import { chooseVoice, isKokoro, kokoroVoicesFor, offerVoices } from './voices.ts'

const HIGHLIGHT = 'urdr-speech'
const WORD = 'urdr-speech-word'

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
 * highlights the sentence being spoken (and the word, where the voice reports it), and exposes play/pause/skip plus voice and speed.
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

  /** Load everything on the page. */
  const loadPage = useCallback(() => {
    if (contentRef.current) speaker.load(buildSegments(contentRef.current, lang))
  }, [contentRef, lang])

  // Latest callbacks, without restarting anything when they change.
  useLayoutEffect(() => {
    speaker.setEvents({
      onSegment: (seg) => {
        highlight(contentRef.current, seg)
        onSegment?.(seg)
      },
      // Voices that can say where they are also mark the word; others leave the sentence.
      onWord: (seg, start, end) => highlightWord(contentRef.current, seg, start, end),
      onEnd: () => onEnd?.(),
    })
  }, [contentRef, onSegment, onEnd])

  const voices = useQuery({ queryKey: ['tts-voices'], queryFn: loadVoices, staleTime: Infinity })
  const all = voices.data ?? []
  const offered = offerVoices(all, {
    lang,
    favorites: settings.ttsFavorites,
    favoritesOnly: settings.ttsFavoritesOnly,
  })
  const voice = chooseVoice(all, offered, { lang, preferred: settings.ttsVoice })
  const kokoroStatus = useSyncExternalStore(
    kokoroStatusStore.subscribe,
    kokoroStatusStore.getSnapshot,
  )
  useEffect(() => {
    speaker.configure({ voice, rate: settings.ttsRate, lang })
    // A Kokoro voice was chosen: get its model ready (the first time, a download).
    if (isKokoro(voice)) kokoro.load()
  }, [voice, settings.ttsRate, lang])

  // New page content: rebuild the segments; continue if a chapter change asked to.
  useEffect(() => {
    if (!contentRef.current || !html) return
    loadPage()
    clearHighlight()
    if (pendingBlock.current !== null) {
      speaker.play(firstAt(pendingBlock.current))
      pendingBlock.current = null
    }
  }, [contentRef, html, loadPage])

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
    supported: speechSupported() || kokoroVoicesFor(lang).length > 0,
    playing: state.playing,
    error: state.error,
    /** The browser's own voices for the text's language (or the favorites among them). */
    voices: offered.browser,
    /** Kokoro's neural voices, made on this device; English only. */
    kokoroVoices: offered.kokoro,
    voice,
    /** Kokoro's model: downloading, ready (on the GPU or CPU), failed. */
    kokoroStatus,
    rate: settings.ttsRate,
    /** Start at the first sentence of `block` (default: where the speaker last was). */
    play: (block?: number) => speaker.play(block === undefined ? undefined : firstAt(block)),
    /** Start at a point, such as where a selection begins, and go on from there. */
    playFrom: (at: { block: number; offset: number }) => {
      const content = contentRef.current
      if (!content) return
      pendingBlock.current = null
      const from = segmentsFrom(buildSegments(content, lang), content, at)
      speaker.load(from.segments)
      speaker.play(from.index)
    },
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
      const next =
        offered.kokoro.find((v) => v.voiceURI === uri) ?? all.find((v) => v.voiceURI === uri)
      speaker.configure({ voice: next ?? null }, { restart: true })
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
  CSS.highlights.delete(WORD)
}

/** Marks the word being spoken: `start` and `end` are offsets into the segment's text. */
function highlightWord(content: HTMLElement | null, seg: Segment, start: number, end: number) {
  if (!content || typeof Highlight === 'undefined' || !CSS.highlights) return
  const raw = (content.children[seg.block]?.textContent ?? '').slice(seg.start, seg.end)
  const range = offsetsToRange(content, {
    start: { block: seg.block, offset: seg.start + blockOffset(raw, start) },
    end: { block: seg.block, offset: seg.start + blockOffset(raw, end) },
  })
  if (!range) return
  const word = new Highlight(range)
  word.priority = 1
  CSS.highlights.set(WORD, word)
}

function clearHighlight() {
  if (typeof CSS === 'undefined' || !CSS.highlights) return
  CSS.highlights.delete(HIGHLIGHT)
  CSS.highlights.delete(WORD)
}
