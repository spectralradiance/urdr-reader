import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { fieldClass } from '../../fylgja/ui/controls.tsx'
import { isTouch } from '../../ui/touch.ts'
import { BANDS, clamp, FLAT, MOST, parseFeq, PRESETS } from './equalizer.ts'
import { AS_RECORDED, changesSound, sound, useSound, type SoundSettings } from './sound.ts'

const hertz = (f: number) => (f < 1000 ? `${f}` : `${Math.round(f / 100) / 10}k`)
const signed = (db: number) => (db > 0 ? `+${db}` : `${db}`)
const sameBands = (a: readonly number[], b: readonly number[]) => a.every((v, i) => v === b[i])

/** The equalizer and the other effects. */
export function SoundPanel() {
  const s = useSound()
  return (
    <div className="mx-auto max-w-6xl px-4 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="font-semibold">Sound</h2>
        <Check label="Effects on" name="on" />
        <button
          type="button"
          onClick={() => sound.change({ ...AS_RECORDED, presets: s.presets })}
          className="text-sm text-muted underline hover:text-fg"
        >
          Set everything back
        </button>
      </div>
      {isTouch() && changesSound(s) && (
        <p className="mt-2 text-sm text-muted">
          With effects on, the music may stop when this device’s screen locks.
        </p>
      )}
      <div className={`mt-4 grid gap-8 lg:grid-cols-[1fr_18rem] ${s.on ? '' : 'opacity-50'}`}>
        <Equalizer />
        <div className="space-y-3 text-sm">
          <Check label="Even out loud and quiet" name="even" />
          <Check label="Stop loud parts from crackling" name="limiter" />
          <Slider
            label="Stereo width"
            name="width"
            max={200}
            says={(v) => (v === 0 ? 'mono' : v === 100 ? 'as recorded' : `${v}%`)}
          />
          <Slider
            label="Blend sides, for headphones"
            name="crossfeed"
            max={100}
            says={(v) => (v ? `${v}%` : 'off')}
          />
          <Slider label="Reverb" name="reverb" max={100} says={(v) => (v ? `${v}%` : 'off')} />
          <Slider
            label="Speed"
            name="speed"
            min={0.5}
            max={2}
            step={0.05}
            says={(v) => (v === 1 ? 'normal' : `${v}×`)}
          />
          {s.speed !== 1 && <Check label="Keep the pitch" name="keepPitch" />}
        </div>
      </div>
    </div>
  )
}

function Equalizer() {
  const { bands, preamp, presets } = useSound()
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const own = presets.find((p) => sameBands(p.bands, bands))
  const builtIn = Object.keys(PRESETS).find((n) => sameBands(PRESETS[n], bands))

  const save = () => {
    const wanted = name.trim()
    if (!wanted) return
    sound.change({
      presets: [...presets.filter((p) => p.name !== wanted), { name: wanted, bands }],
    })
    setName('')
  }
  const load = async (file: File | undefined) => {
    if (!file) return
    try {
      const read = parseFeq(await file.text())
      const called = file.name.replace(/\.feq$/i, '')
      sound.change({
        bands: read,
        presets: [...presets.filter((p) => p.name !== called), { name: called, bands: read }],
      })
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section aria-label="Equalizer" className="min-w-0">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select
          aria-label="Equalizer preset"
          value={own ? `own:${own.name}` : (builtIn ?? '')}
          onChange={(e) => {
            const chosen = e.target.value
            const found = chosen.startsWith('own:')
              ? presets.find((p) => p.name === chosen.slice(4))?.bands
              : PRESETS[chosen]
            if (found) sound.change({ bands: found })
          }}
          className={fieldClass}
        >
          {!own && !builtIn && <option value="">Your own settings</option>}
          {presets.length > 0 && (
            <optgroup label="Saved">
              {presets.map((p) => (
                <option key={p.name} value={`own:${p.name}`}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Presets">
            {Object.keys(PRESETS).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </optgroup>
        </select>
        {own ? (
          <button
            type="button"
            onClick={() => sound.change({ presets: presets.filter((p) => p !== own) })}
            aria-label={`Delete the preset ${own.name}`}
            title="Delete this preset"
            className="rounded p-1.5 text-muted hover:text-fg"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        ) : (
          !builtIn && (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                save()
              }}
            >
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Name for this preset"
                placeholder="Name it to save it"
                className={`${fieldClass} w-44`}
              />
              <button
                type="submit"
                disabled={!name.trim()}
                className="underline disabled:opacity-50"
              >
                Save
              </button>
            </form>
          )
        )}
        <label className="ml-auto cursor-pointer text-muted underline focus-within:outline-2 hover:text-fg">
          Open a foobar2000 preset
          <input
            type="file"
            accept=".feq"
            className="sr-only"
            onChange={(e) => {
              void load(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
        <div className="flex w-9 shrink-0">
          <Fader
            label="Preamp"
            value={preamp}
            onChange={(v) => sound.change({ preamp: v })}
            below="pre"
          />
        </div>
        <div className="min-w-[33rem] flex-1 border-l border-border pl-3">
          <Curve bands={bands} />
          <div className="flex">
            {BANDS.map((f, i) => (
              <Fader
                key={f}
                label={`${hertz(f)} hertz`}
                value={bands[i]}
                onChange={(v) => sound.change({ bands: bands.with(i, v) })}
                below={hertz(f)}
              />
            ))}
          </div>
        </div>
      </div>
      <p className="mt-2 text-xs text-muted">
        Low sounds are on the left. Double-click a slider to put it back to 0.{' '}
        <button
          type="button"
          onClick={() => sound.change({ bands: FLAT, preamp: 0 })}
          className="underline hover:text-fg"
        >
          Put all back to 0
        </button>
      </p>
    </section>
  )
}

/** One upright slider, in dB. */
function Fader({
  label,
  value,
  onChange,
  below,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  below: string
}) {
  return (
    <div className="flex min-w-7 flex-1 flex-col items-center gap-1 self-end text-[0.65rem] text-muted tabular-nums">
      <span className={value ? 'text-fg' : ''}>{signed(value)}</span>
      <input
        type="range"
        min={-MOST}
        max={MOST}
        step={1}
        value={value}
        aria-label={label}
        aria-valuetext={`${signed(value)} dB`}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => onChange(0)}
        className="h-28 w-4 accent-[var(--accent)] [direction:rtl] [writing-mode:vertical-lr]"
      />
      <span>{below}</span>
    </div>
  )
}

/** The shape the sliders make. */
function Curve({ bands }: { bands: number[] }) {
  const steps = 120
  // Drawn through the sliders' values, which the filters are fitted to.
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const at = clamp((i / steps) * BANDS.length - 0.5, 0, BANDS.length - 1)
    const low = Math.floor(at)
    const t = (1 - Math.cos((at - low) * Math.PI)) / 2
    const db = bands[low] * (1 - t) + (bands[low + 1] ?? bands[low]) * t
    return `${(i / steps) * 100},${20 - (db / MOST) * 18}`
  })
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-12 w-full" aria-hidden>
      <line
        x1="0"
        x2="100"
        y1="20"
        y2="20"
        className="stroke-border"
        vectorEffect="non-scaling-stroke"
      />
      <polyline
        points={points.join(' ')}
        fill="none"
        strokeWidth="1.5"
        className="stroke-accent"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

type Flag = 'on' | 'even' | 'limiter' | 'keepPitch'
type Amount = 'width' | 'crossfeed' | 'reverb' | 'speed'

function Check({ label, name }: { label: string; name: Flag }) {
  const s = useSound()
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={s[name]}
        onChange={(e) => sound.change({ [name]: e.target.checked } as Partial<SoundSettings>)}
        className="accent-[var(--accent)]"
      />
      {label}
    </label>
  )
}

function Slider({
  label,
  name,
  min = 0,
  max,
  step = 5,
  says,
}: {
  label: string
  name: Amount
  min?: number
  max: number
  step?: number
  says: (value: number) => string
}) {
  const value = useSound()[name]
  const set = (v: number) => sound.change({ [name]: v } as Partial<SoundSettings>)
  return (
    <label className="block">
      <span className="flex justify-between">
        {label} <span className="text-muted">{says(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={says(value)}
        onChange={(e) => set(Number(e.target.value))}
        onDoubleClick={() => set(AS_RECORDED[name])}
        className="h-1 w-full touch:h-8 accent-[var(--accent)]"
      />
    </label>
  )
}
