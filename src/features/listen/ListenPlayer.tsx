import { LocateFixed, Pause, Play, X } from 'lucide-react'
import { useLayoutEffect, type CSSProperties } from 'react'
import { Link, useLocation } from 'react-router'
import { scaled } from '../../ui/touch.ts'
import { clock } from '../music/collection.ts'
import {
  listener,
  RATES,
  useListener,
  useListenerLength,
  useListenerTime,
  type Recording,
} from './listener.ts'

/** Also in the bar's class below. */
const HEIGHT = 56
const round =
  'grid h-9 min-w-9 shrink-0 place-items-center rounded-full text-xs tabular-nums hover:bg-surface-2'

function Buttons() {
  const { playing } = useListener()
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => listener.by(-15)}
        className={round}
        aria-label="Back 15 seconds"
        title="Back 15 seconds"
      >
        −15
      </button>
      <button
        type="button"
        onClick={() => listener.toggle()}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-fg"
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? (
          <Pause className="size-5" aria-hidden />
        ) : (
          <Play className="size-5" aria-hidden />
        )}
      </button>
      <button
        type="button"
        onClick={() => listener.by(30)}
        className={round}
        aria-label="Forward 30 seconds"
        title="Forward 30 seconds"
      >
        +30
      </button>
    </div>
  )
}

function Seek({ className }: { className: string }) {
  const time = useListenerTime()
  const length = useListenerLength()
  return (
    <div className={`${className} items-center gap-2 text-xs text-muted tabular-nums`}>
      <span>{clock(time)}</span>
      <input
        type="range"
        min={0}
        max={Math.max(1, Math.floor(length))}
        value={time}
        aria-label="Place in the recording"
        aria-valuetext={`${clock(time)} of ${clock(length)}`}
        onChange={(e) => listener.seek(Number(e.target.value))}
        className="h-1 min-w-0 flex-1 touch:h-8 accent-[var(--accent)]"
      />
      <span>{clock(length)}</span>
    </div>
  )
}

function Rate() {
  const { rate } = useListener()
  return (
    <select
      value={rate}
      onChange={(e) => listener.setRate(Number(e.target.value))}
      aria-label="Speed"
      className="shrink-0 rounded-md border border-border bg-bg px-1.5 py-1 text-xs"
    >
      {RATES.map((r) => (
        <option key={r} value={r}>
          {r}×
        </option>
      ))}
    </select>
  )
}

function Close() {
  return (
    <button
      type="button"
      onClick={() => listener.stop()}
      className={`${round} text-muted`}
      aria-label="Stop listening"
      title="Stop listening"
    >
      <X className="size-4" aria-hidden />
    </button>
  )
}

const under = (r: Recording, track: number) =>
  [r.by, r.tracks.length > 1 && `${track + 1} of ${r.tracks.length}`].filter(Boolean).join(' · ')

/** Under the main menu while something is being listened to, on every page. */
export function ListenBar() {
  const { recording, track, notice } = useListener()
  const on = recording !== null
  useLayoutEffect(() => {
    if (!on) return
    const root = document.documentElement.style
    root.setProperty('--listen-bar', `${scaled(HEIGHT)}px`)
    return () => void root.removeProperty('--listen-bar')
  }, [on])
  if (!recording) return null
  return (
    <div role="region" aria-label="Listening" className="border-t border-border">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 max-sm:gap-2">
        {recording.picture && (
          <img src={recording.picture} alt="" className="size-10 shrink-0 rounded object-cover" />
        )}
        <Link to={recording.page} className="min-w-0 flex-1 sm:max-w-64" title={recording.title}>
          <p className="truncate text-sm font-medium hover:underline">{recording.title}</p>
          <p role={notice ? 'alert' : undefined} className="truncate text-xs text-muted">
            {notice ?? under(recording, track)}
          </p>
        </Link>
        <Buttons />
        <Seek className="hidden min-w-0 flex-1 sm:flex" />
        <div className="max-sm:hidden">
          <Rate />
        </div>
        <Close />
      </div>
    </div>
  )
}

/** The same, floating over a reader's page with the words of the recording. */
export function ListenPill({
  onHere,
  style,
}: {
  /** Listens from what's on the page. */
  onHere: () => void
  style?: CSSProperties
}) {
  const { notice } = useListener()
  return (
    <div
      role="region"
      aria-label="Listening"
      style={style}
      className="fixed left-1/2 z-30 flex w-[34rem] max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-surface py-1.5 pr-1.5 pl-2 shadow-lg"
    >
      <Buttons />
      {notice ? (
        <p role="alert" className="min-w-0 flex-1 text-xs">
          {notice}
        </p>
      ) : (
        <Seek className="flex min-w-0 flex-1" />
      )}
      <button
        type="button"
        onClick={onHere}
        className={`${round} text-muted`}
        aria-label="Listen from this page"
        title="Listen from this page"
      >
        <LocateFixed className="size-4" aria-hidden />
      </button>
      <Rate />
      <Close />
    </div>
  )
}

/** What's on, in the top bar of a reader showing something else. */
export function ListenMini() {
  const { recording, playing } = useListener()
  const { pathname } = useLocation()
  if (!recording || pathname === recording.page || pathname.startsWith(`${recording.page}/`))
    return null
  return (
    <div
      role="region"
      aria-label="Listening"
      title={[recording.title, recording.by].filter(Boolean).join(' · ')}
      className="mr-1 flex max-w-60 min-w-0 items-center gap-1 rounded-full bg-surface-2 px-2 py-1 text-xs max-md:hidden"
    >
      <button
        type="button"
        onClick={() => listener.toggle()}
        className="grid size-6 shrink-0 place-items-center rounded hover:bg-bg/60"
        aria-label={playing ? 'Pause the recording' : 'Play the recording'}
      >
        {playing ? (
          <Pause className="size-3.5" aria-hidden />
        ) : (
          <Play className="size-3.5" aria-hidden />
        )}
      </button>
      <Link to={recording.page} className="truncate hover:underline">
        {recording.title}
      </Link>
    </div>
  )
}
