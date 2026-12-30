/** Text and spacing are a little larger on tablets (see index.css); lengths in pixels go with them. */
export function scaled(px: number): number {
  if (typeof document === 'undefined') return px
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize)
  return root > 0 ? Math.round((px * root) / 16) : px
}

/** Whether fingers are the main way of pointing. */
export const isTouch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false
