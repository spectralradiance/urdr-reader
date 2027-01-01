import { useEffect, useEffectEvent } from 'react'

/**
 * Gives the page the whole screen while `on`: no taskbar, and on a phone or tablet no status bar
 * or Home and Back buttons. `onLeft` is for when the user leaves it by the system's own way, such
 * as Escape or Back. iPhones don't offer it to web pages, and there the page stays as it is.
 */
export function useFullScreen(on: boolean, onLeft: () => void) {
  const left = useEffectEvent(onLeft)
  useEffect(() => {
    const page = document.documentElement
    if (!on || !page.requestFullscreen) return
    let over = false
    let filled = false
    const close = () => {
      if (document.fullscreenElement === page) document.exitFullscreen().catch(() => {})
    }
    const onChange = () => {
      if (!filled || document.fullscreenElement) return
      filled = false
      left()
    }
    document.addEventListener('fullscreenchange', onChange)
    page.requestFullscreen({ navigationUI: 'hide' }).then(
      () => {
        if (over) close()
        else filled = true
      },
      () => {}, // Refused, which costs nothing but the full screen.
    )
    return () => {
      over = true
      document.removeEventListener('fullscreenchange', onChange)
      close()
    }
  }, [on])
}
