import { CloudRain, Pause, Play } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from '../reader/Sheet.tsx'
import { ambient, useAmbient } from './ambient.ts'
import { SOUND_IDS, SOUNDS } from './sounds.ts'

const KINDS = [
  { kind: 'nature', label: 'Nature' },
  { kind: 'music', label: 'Ambient music' },
  { kind: 'noise', label: 'Steady noise' },
]

/** Opens the background sounds; lit while they play. */
export function AmbientButton({
  className,
  icon,
  quiet = '',
  label,
}: {
  className: string
  icon: string
  /** Its colour while nothing plays. */
  quiet?: string
  /** Words beside the picture, where there's room. */
  label?: string
}) {
  const { playing } = useAmbient()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${className} ${playing ? 'text-accent' : quiet}`}
        aria-label={playing ? 'Background sounds (playing)' : 'Background sounds'}
        title="Background sounds"
      >
        <CloudRain className={icon} aria-hidden />
        {label}
      </button>
      {/* On the page itself: a bar that moves or blurs would hold the panel inside it. */}
      {open && createPortal(<Panel onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

/** Keys that turn pages in the readers, which mustn't while this is open. */
const TURNS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ']

function Panel({ onClose }: { onClose: () => void }) {
  const { playing, volume, levels } = useAmbient()
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (!TURNS.includes(e.key)) return
    e.stopImmediatePropagation()
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', listener, { capture: true })
    return () => window.removeEventListener('keydown', listener, { capture: true })
  }, [])
  const any = Object.keys(levels).length > 0

  return (
    <Sheet side="right" title="Background sounds" onClose={onClose}>
      <div className="space-y-6 p-2 text-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => ambient.setPlaying(!playing)}
            disabled={!any}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-fg disabled:opacity-40"
            aria-label={playing ? 'Pause background sounds' : 'Play background sounds'}
          >
            {playing ? (
              <Pause className="size-5" aria-hidden />
            ) : (
              <Play className="size-5" aria-hidden />
            )}
          </button>
          <Level
            label="Volume of all sounds"
            value={volume}
            onChange={(v) => ambient.setVolume(v)}
          />
        </div>
        {KINDS.map(({ kind, label }) => (
          <div key={kind} role="group" aria-label={label}>
            <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
            <ul className="space-y-2">
              {SOUND_IDS.filter((id) => SOUNDS[id].kind === kind).map((id) => {
                const level = levels[id]
                return (
                  <li key={id} className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-pressed={level !== undefined}
                      onClick={() => ambient.toggle(id)}
                      className={`w-32 shrink-0 rounded-md border px-3 py-2 text-left ${level === undefined ? 'border-border hover:bg-surface-2' : 'border-accent text-accent'}`}
                    >
                      {SOUNDS[id].label}
                    </button>
                    {level !== undefined && (
                      <Level
                        label={`Volume of ${SOUNDS[id].label.toLowerCase()}`}
                        value={level}
                        onChange={(v) => ambient.setLevel(id, v)}
                      />
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
        <p className="text-xs text-muted">
          Choose as many as you like. They go on over music and reading aloud.
        </p>
      </div>
    </Sheet>
  )
}

function Level({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <input
      type="range"
      min={0}
      max={100}
      value={Math.round(value * 100)}
      aria-label={label}
      onChange={(e) => onChange(Number(e.target.value) / 100)}
      className="h-1 min-w-0 flex-1 accent-[var(--accent)] touch:h-8"
    />
  )
}
