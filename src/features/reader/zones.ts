/** The parts of a page that do something when clicked or tapped. */
export type Zone = 'previous' | 'next' | 'menu'

/** Which part `x` is in, on a page `width` wide. Without `sides`, all of it shows the menu. */
export function zoneAt(x: number, width: number, sides: boolean): Zone {
  if (sides && x < width * 0.3) return 'previous'
  if (sides && x > width * 0.7) return 'next'
  return 'menu'
}
