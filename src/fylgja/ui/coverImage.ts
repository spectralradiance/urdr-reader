/**
 * Open Library keeps each cover about 180 and 360 pixels wide. Offering both lets the browser
 * take the sharper one only where the cover is drawn large.
 */
export function coverSizes(url: string): { srcSet: string; sizes: string } | undefined {
  const base = /^(https:\/\/covers\.openlibrary\.org\/b\/id\/\d+)-M\.jpg$/.exec(url)?.[1]
  if (!base) return undefined
  return { srcSet: `${base}-M.jpg 180w, ${base}-L.jpg 360w`, sizes: 'auto, 180px' }
}

const HUES = [18, 32, 145, 200, 228, 265, 340, 5]

/** The same colour every time for the same title. */
export const titleHue = (title: string) =>
  HUES[[...title].reduce((n, c) => n + (c.codePointAt(0) ?? 0), 0) % HUES.length]
