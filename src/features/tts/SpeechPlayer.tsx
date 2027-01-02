import { Pause, Play, SkipBack, SkipForward, X } from 'lucide-react'
import type { KokoroStatus } from '@norn-apps/speech-kokoro'
import type { CSSProperties } from 'react'
import type { Speech } from './useSpeech.ts'
import { isKokoro } from './voices.ts'

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2]

/** Floating read-aloud controls: back a sentence, play/pause, forward, speed, voice, close. */
export function SpeechPlayer({
  speech,
  onClose,
  style,
}: {
  speech: Speech
  onClose: () => void
  style?: CSSProperties
}) {
  if (!speech.supported)
    return (
      <Shell style={style} onClose={onClose}>
        <p className="px-2 text-sm text-muted">This browser can't read aloud.</p>
      </Shell>
    )

  return (
    <Shell style={style} onClose={onClose}>
      <button
        type="button"
        onClick={() => speech.skip(-1)}
        className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
        aria-label="Previous sentence"
        title="Previous sentence"
      >
        <SkipBack className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => (speech.playing ? speech.pause() : speech.play())}
        className="grid size-10 place-items-center rounded-full bg-accent text-accent-fg"
        aria-label={speech.playing ? 'Pause' : 'Read aloud'}
      >
        {speech.playing ? (
          <Pause className="size-5" aria-hidden />
        ) : (
          <Play className="size-5" aria-hidden />
        )}
      </button>
      <button
        type="button"
        onClick={() => speech.skip(1)}
        className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
        aria-label="Next sentence"
        title="Next sentence"
      >
        <SkipForward className="size-4" aria-hidden />
      </button>

      <select
        value={speech.rate}
        onChange={(e) => speech.setRate(Number(e.target.value))}
        aria-label="Speed"
        className="rounded-md border border-border bg-bg px-1.5 py-1 text-xs"
      >
        {RATES.map((r) => (
          <option key={r} value={r}>
            {r}×
          </option>
        ))}
      </select>

      {speech.voices.length + speech.kokoroVoices.length > 1 && (
        <select
          value={speech.voice?.voiceURI ?? ''}
          onChange={(e) => speech.setVoice(e.target.value)}
          aria-label="Voice"
          title="Kokoro voices are made on this device, on the graphics card where it can; the first one downloads a voice model once"
          className="w-28 min-w-0 truncate rounded-md border border-border bg-bg px-1.5 py-1 text-xs sm:w-40"
        >
          {speech.voices.length > 0 && (
            <optgroup label="This device’s voices">
              {speech.voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name}
                </option>
              ))}
            </optgroup>
          )}
          {speech.kokoroVoices.length > 0 && (
            <optgroup label="Kokoro (neural, made on this device)">
              {speech.kokoroVoices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      )}

      {isKokoro(speech.voice) && <KokoroState status={speech.kokoroStatus} />}

      {speech.error && (
        <span className="text-xs text-red-600 dark:text-red-400">{speech.error}</span>
      )}
    </Shell>
  )
}

/** Where Kokoro's model is: downloading, starting, on the GPU or the CPU, or failed. */
function KokoroState({ status }: { status: KokoroStatus }) {
  const className = 'shrink-0 text-xs text-muted'
  if (status.state === 'loading') {
    const percent = status.fraction === null ? null : Math.round(status.fraction * 100)
    return (
      <span
        className={className}
        title="The Kokoro voice model downloads once, then stays on this device"
      >
        {percent === null || percent >= 100 ? 'Starting…' : `Getting ready ${percent}%`}
      </span>
    )
  }
  if (status.state === 'ready')
    return (
      <span
        className={className}
        title={
          status.device === 'webgpu'
            ? 'Kokoro runs on the graphics card (WebGPU)'
            : 'Kokoro runs on the processor: no WebGPU here'
        }
      >
        {status.device === 'webgpu' ? 'GPU' : 'CPU'}
      </span>
    )
  if (status.state === 'error')
    return (
      <span className="text-xs text-red-600 dark:text-red-400" title={status.message}>
        Kokoro failed to load
      </span>
    )
  return null
}

function Shell({
  style,
  onClose,
  children,
}: {
  style?: CSSProperties
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div
      role="region"
      aria-label="Read aloud"
      style={style}
      className="fixed left-1/2 z-30 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-surface py-1.5 pr-1.5 pl-2 shadow-lg"
    >
      {children}
      <button
        type="button"
        onClick={onClose}
        className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
        aria-label="Stop reading aloud"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}
