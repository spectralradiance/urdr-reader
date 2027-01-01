import { useEffect, useSyncExternalStore } from 'react'
import { inDesktopApp } from '../fylgja/storage/folderFileStore.ts'

/**
 * The desktop window has no title bar. The app's own bar is at the top of it, and the system draws
 * its buttons (minimize, maximize, close) over the end of that. Styles find them by the
 * --window-… lengths in index.css; this is for what has to be worked out in a script.
 */
interface ButtonsOverlay extends EventTarget {
  readonly visible: boolean
  getTitlebarAreaRect(): DOMRect
}

// Only in Urdr's own window: a browser built into another app can be told of that app's buttons.
const overlay =
  typeof navigator !== 'undefined' && / Electron\//.test(navigator.userAgent)
    ? (navigator as { windowControlsOverlay?: ButtonsOverlay }).windowControlsOverlay
    : undefined

const subscribe = (f: () => void) => {
  if (!overlay) return () => {}
  overlay.addEventListener('geometrychange', f)
  document.addEventListener('fullscreenchange', f)
  return () => {
    overlay.removeEventListener('geometrychange', f)
    document.removeEventListener('fullscreenchange', f)
  }
}

/** How tall the window's buttons are; 0 in a browser, and when the page fills the screen. */
export const useWindowBar = () =>
  useSyncExternalStore(subscribe, () =>
    // They're still counted there, though they don't show.
    overlay?.visible && document.fullscreenElement !== document.documentElement
      ? Math.round(overlay.getTitlebarAreaRect().height)
      : 0,
  )

/** Makes the window's buttons as tall as the bar they're in, in rem. Answered by desktop/main.ts. */
export function useButtonsHeight(rem: number) {
  useEffect(() => {
    if (!inDesktopApp()) return
    let sent = ''
    const send = () => {
      const height = rem * parseFloat(getComputedStyle(document.documentElement).fontSize)
      // Zooming changes their size on the screen, though not on the page.
      const now = `${height} ${devicePixelRatio}`
      if (now === sent) return
      sent = now
      fetch(`/window-buttons?height=${height}`, {
        method: 'POST',
        headers: { 'x-urdr': '1' },
      }).catch((e: unknown) => console.warn('The window’s buttons kept their size', e))
    }
    send()
    window.addEventListener('resize', send)
    return () => window.removeEventListener('resize', send)
  }, [rem])
}
