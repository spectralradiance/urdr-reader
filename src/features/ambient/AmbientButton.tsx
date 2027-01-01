import { CloudRain } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from '../reader/Sheet.tsx'
import { useAmbient } from './ambient.ts'
import { SoundControls } from './SoundControls.tsx'

/** Opens the background sounds beside what's being read; lit while they play. */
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

  return (
    <Sheet side="right" title="Background sounds" onClose={onClose}>
      <div className="p-2">
        <SoundControls />
      </div>
    </Sheet>
  )
}
