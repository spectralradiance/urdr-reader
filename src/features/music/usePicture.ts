import { useEffect, useRef, type RefObject } from 'react'
import type { Painter } from './pictures.ts'
import { sound } from './sound.ts'

/**
 * Draws the music on a canvas while it plays, and lets the picture settle when it's paused.
 * `paint` must stay the same between renders. `onFail` hears that it can't be drawn here; only a
 * picture that gives it is worth sending the music another way for (see Sound.watch).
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
    const c = canvas.current
    if (!c) return
    let end: (() => void) | undefined
    const begin = () => {
      const { scopes, stop } = sound.watch(!!failed.current)
      let draw: ((now: number) => void) | undefined
      try {
        if (scopes) draw = paint(c, scopes)
      } catch (e) {
        console.warn('The music can’t be drawn here.', e)
      }
      if (!draw) {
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
      return () => {
        run.current = () => {}
        clearTimeout(rest)
        cancelAnimationFrame(frame)
        stop()
      }
    }
    const watcher = new ResizeObserver(() => {
      // A row's line is left out of a narrow page, and nothing is to be measured for it then.
      if (!c.clientWidth || !c.clientHeight) {
        end?.()
        end = undefined
        return
      }
      const scale = window.devicePixelRatio
      c.width = Math.max(1, Math.round(c.clientWidth * scale))
      c.height = Math.max(1, Math.round(c.clientHeight * scale))
      end ??= begin()
      run.current(on.current)
    })
    watcher.observe(c)
    return () => {
      watcher.disconnect()
      end?.()
    }
  }, [canvas, paint])

  useEffect(() => {
    on.current = playing
    run.current(playing)
  }, [playing])
}
