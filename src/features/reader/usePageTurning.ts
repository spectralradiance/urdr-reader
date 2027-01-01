import { useRef, type MouseEvent, type PointerEvent, type WheelEvent } from 'react'
import { zoneAt } from './zones.ts'

/** Turning pages by tapping the sides, swiping and the mouse wheel: what the page's element needs. */
export function usePageTurning({
  turn,
  onMiddle,
  sides,
  width,
  still = true,
}: {
  turn: (dir: 1 | -1) => void
  /** Clicked or tapped between the sides. */
  onMiddle: () => void
  /** Whether the sides turn the page. */
  sides: boolean
  width: number
  /** The whole page is in view. Otherwise swiping and the wheel move about in it. */
  still?: boolean
}) {
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  /** The click to come only ends a swipe, or lets go of selected text. */
  const spentClick = useRef(false)
  const onPointerDown = (e: PointerEvent) => {
    spentClick.current = !!window.getSelection()?.toString()
    swipeStart.current =
      still && e.pointerType !== 'mouse' && e.isPrimary && !spentClick.current
        ? { x: e.clientX, y: e.clientY }
        : null
  }
  const onPointerUp = (e: PointerEvent) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start || window.getSelection()?.toString()) return
    const dx = e.clientX - start.x
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - start.y)) {
      turn(dx < 0 ? 1 : -1)
      spentClick.current = true
    }
  }
  const onPointerCancel = () => {
    swipeStart.current = null
  }
  const onClick = (e: MouseEvent) => {
    if (spentClick.current) return void (spentClick.current = false)
    if ((e.target as Element).closest('a') || window.getSelection()?.toString()) return
    const zone = zoneAt(e.clientX, width, sides)
    if (zone === 'previous') turn(-1)
    else if (zone === 'next') turn(1)
    else onMiddle()
  }
  /** One page a notch; a trackpad's long glide is one page too. */
  const wheel = useRef({ last: 0, turned: 0 })
  const onWheel = (e: WheelEvent) => {
    const by = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    if (!still || e.ctrlKey || !by) return
    const { last, turned } = wheel.current
    const now = e.timeStamp
    wheel.current.last = now
    if (now - last < 150 && (Math.abs(by) < 100 || now - turned < 200)) return
    wheel.current.turned = now
    turn(by > 0 ? 1 : -1)
  }
  return { onPointerDown, onPointerUp, onPointerCancel, onClick, onWheel }
}
