import { Pause, Play } from 'lucide-react'
import { ambient, useAmbient } from './ambient.ts'
import { SOUND_IDS, SOUNDS } from './sounds.ts'

const KINDS = [
  { kind: 'nature', label: 'Nature' },
  { kind: 'music', label: 'Ambient music' },
  { kind: 'noise', label: 'Steady noise' },
]

/** The background sounds to choose from, in one column, or side by side on a page. */
export function SoundControls({ wide = false }: { wide?: boolean }) {
  const { playing, volume, levels } = useAmbient()
  const any = Object.keys(levels).length > 0
  return (
    <div className="space-y-6 text-sm">
      <div className={`flex items-center gap-3 ${wide ? 'max-w-md' : ''}`}>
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
        <Level label="Volume of all sounds" value={volume} onChange={(v) => ambient.setVolume(v)} />
      </div>
      <div className={wide ? 'grid gap-8 md:grid-cols-2 lg:grid-cols-3' : 'space-y-6'}>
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
      </div>
      <p className="text-xs text-muted">
        Choose as many as you like. They go on over music and reading aloud.
      </p>
    </div>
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
