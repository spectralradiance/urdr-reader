import { ChevronLeft, ChevronRight, Menu } from 'lucide-react'
import { useEffect, useState, type RefObject } from 'react'
import { zoneAt, type Zone } from './zones.ts'

/** How long they stay once the mouse is still. */
const IDLE_MS = 1500
/** How long one stays once the finger has gone. */
const LINGER_MS = 350
/** A finger held longer than this is selecting text, and one moved further than this is swiping. */
const HOLD_MS = 600
const SLIP = 10

/**
 * Shows what clicking or tapping a page does. All of them while the mouse moves, and on a touch
 * screen the one being pressed. They only mark the places: the page itself takes the clicks.
 */
export function PageControls({
  pageRef,
  width,
  sides,
  can,
}: {
  pageRef: RefObject<HTMLElement | null>
  width: number
  /** Whether the sides turn the page. */
  sides: boolean
  /** What there is to do now: no previous page at the start, say. */
  can: Record<Zone, boolean>
}) {
  const [shown, setShown] = useState<{ by: 'mouse' | 'touch'; zone: Zone } | null>(null)

  useEffect(() => {
    const el = pageRef.current
    if (!el) return
    let timer: number | undefined
    let mouse: { x: number; y: number } | null = null
    let finger: { x: number; y: number } | null = null

    const show = (by: 'mouse' | 'touch', zone: Zone, ms: number) => {
      setShown((now) => (now?.by === by && now.zone === zone ? now : { by, zone }))
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setShown(null), ms)
    }
    const hide = () => {
      window.clearTimeout(timer)
      finger = null
      setShown(null)
    }
    const onMove = (e: PointerEvent) => {
      const at = { x: e.clientX, y: e.clientY }
      if (e.pointerType !== 'mouse') {
        if (finger && Math.hypot(at.x - finger.x, at.y - finger.y) > SLIP) hide()
        return
      }
      // The browser also says the mouse moved when the page under it did.
      const moved = mouse && (mouse.x !== at.x || mouse.y !== at.y)
      mouse = at
      // With the button down, text is being selected.
      if (e.buttons) hide()
      else if (moved) show('mouse', zoneAt(at.x, width, sides), IDLE_MS)
    }
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return
      const onLink = e.target instanceof Element && e.target.closest('a')
      // A second finger is pinching, and a tap with text selected only lets go of it.
      if (!e.isPrimary || onLink || window.getSelection()?.toString()) return hide()
      finger = { x: e.clientX, y: e.clientY }
      show('touch', zoneAt(finger.x, width, sides), HOLD_MS)
    }
    const onUp = () => {
      if (!finger) return
      finger = null
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setShown(null), LINGER_MS)
    }

    const onLeave = (e: PointerEvent) => {
      // A finger leaves as it's lifted, and its button is to linger.
      if (e.pointerType === 'mouse') hide()
    }

    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', hide)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      window.clearTimeout(timer)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', hide)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [pageRef, width, sides])

  const look = (zone: Zone, by?: 'mouse' | 'touch') => {
    const here = shown?.zone === zone
    const visible =
      can[zone] && shown && (by ?? shown.by) === shown.by && (shown.by === 'mouse' || here)
    return `absolute grid place-items-center border bg-surface shadow-md transition-opacity duration-200 motion-reduce:transition-none ${here ? 'border-accent text-accent' : 'border-border text-muted'} ${visible ? 'opacity-100' : 'opacity-0'}`
  }
  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none" aria-hidden>
      {sides && (
        <>
          <span
            className={`${look('previous')} top-1/2 left-2 size-11 -translate-y-1/2 rounded-full`}
          >
            <ChevronLeft className="size-6" />
          </span>
          <span className={`${look('next')} top-1/2 right-2 size-11 -translate-y-1/2 rounded-full`}>
            <ChevronRight className="size-6" />
          </span>
        </>
      )}
      {/* In the margin above the text for the mouse, and mid-page for a press. */}
      <span
        className={`${look('menu', 'mouse')} top-0 left-1/2 h-6 w-16 -translate-x-1/2 rounded-b-xl border-t-0`}
      >
        <Menu className="size-4" />
      </span>
      <span
        className={`${look('menu', 'touch')} top-1/2 left-1/2 size-11 -translate-1/2 rounded-full`}
      >
        <Menu className="size-5" />
      </span>
    </div>
  )
}
