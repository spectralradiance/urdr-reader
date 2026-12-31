import { useEffect, useRef, type RefObject } from 'react'
import type { Painter } from './pictures.ts'
import { sound } from './sound.ts'

/**
 * Draws the music on a canvas while it plays, and lets the picture settle when it's paused.
 * `paint` must stay the same between renders. `onFail` hears that it can't be drawn here.
 */
export function usePicture(
  canvas: RefObject<HTMLCanvasElement | null>,
  paint: Painter,
  playing: boolean,
  onFail?: () => void,
) {
  const run = useRef<(on: boolean) => void>(() => {})
  const on = useRef(playing)
  const failed = useRef(onFail)
  useEffect(() => {
    failed.current = onFail
  })

  useEffect(() => {
    const { scopes, stop } = sound.watch()
    const c = canvas.current
    let draw: ((now: number) => void) | undefined
    try {
      if (scopes && c) draw = paint(c, scopes)
    } catch (e) {
      console.warn('The music can’t be drawn here.', e)
    }
    if (!draw || !c) {
      failed.current?.()
      return stop
    }
    let frame = 0
    let rest: ReturnType<typeof setTimeout> | undefined
    const next = (now: number) => {
      draw(now)
      frame = requestAnimationFrame(next)
    }
    run.current = (going) => {
      clearTimeout(rest)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(next)
      // Paused, it settles and then rests.
      if (!going) rest = setTimeout(() => cancelAnimationFrame(frame), 1500)
    }
    const watcher = new ResizeObserver(() => {
      const scale = window.devicePixelRatio
      c.width = Math.max(1, Math.round(c.clientWidth * scale))
      c.height = Math.max(1, Math.round(c.clientHeight * scale))
      run.current(on.current)
    })
    watcher.observe(c)
    return () => {
      run.current = () => {}
      clearTimeout(rest)
      cancelAnimationFrame(frame)
      watcher.disconnect()
      stop()
    }
  }, [canvas, paint])

  useEffect(() => {
    on.current = playing
    run.current(playing)
  }, [playing])
}
