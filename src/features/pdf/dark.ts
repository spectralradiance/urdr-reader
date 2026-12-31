// Dark pages: the page is inverted with a CSS filter, and photographs are drawn again on top in
// their own colours, so they don't come out as negatives.

/** A picture's corners on the page, in order around it, as fractions of its width and height. */
export type Quad = [x: number, y: number][]

/** pdf.js gives three corners a picture, six numbers each time; the fourth follows from them. */
export function pictureQuads(coords: ArrayLike<number> | null | undefined): Quad[] {
  if (!coords) return []
  const quads: Quad[] = []
  for (let i = 0; i + 5 < coords.length; i += 6) {
    const [ax, ay, bx, by, cx, cy] = Array.from({ length: 6 }, (_, k) => coords[i + k])
    quads.push([
      [ax, ay],
      [bx, by],
      [bx + cx - ax, by + cy - ay],
      [cx, cy],
    ])
  }
  return quads
}

/**
 * Whether pixels (RGBA) are mostly light: a scanned page, or a diagram on white. Those are read
 * like the page around them, so they go dark with it.
 */
export function isPaper(rgba: ArrayLike<number>): boolean {
  let light = 0
  for (let i = 0; i < rgba.length; i += 4) {
    if (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2] > 170) light++
  }
  return light * 4 > rgba.length / 2
}

const SAMPLE = 24

/** Copy the photographs of a drawn page onto `over`, which lies on top of it. */
export function drawPhotos(page: HTMLCanvasElement, over: HTMLCanvasElement, quads: Quad[]) {
  const { width, height } = page
  // An empty canvas takes no memory, and most pages have no photographs.
  over.width = over.height = 0
  if (!width || !height || !quads.length) return

  const sample = document.createElement('canvas')
  sample.width = sample.height = SAMPLE
  const look = sample.getContext('2d', { willReadFrequently: true })!
  const photos = quads.filter((quad) => {
    const xs = quad.map(([x]) => Math.min(1, Math.max(0, x)) * width)
    const ys = quad.map(([, y]) => Math.min(1, Math.max(0, y)) * height)
    const [x, y] = [Math.min(...xs), Math.min(...ys)]
    const [w, h] = [Math.max(...xs) - x, Math.max(...ys) - y]
    if (w < 1 || h < 1) return false
    look.drawImage(page, x, y, w, h, 0, 0, SAMPLE, SAMPLE)
    return !isPaper(look.getImageData(0, 0, SAMPLE, SAMPLE).data)
  })
  if (!photos.length) return

  over.width = width
  over.height = height
  const ctx = over.getContext('2d')!
  ctx.beginPath()
  for (const quad of photos) {
    quad.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * width, y * height))
    ctx.closePath()
  }
  ctx.clip()
  ctx.drawImage(page, 0, 0)
}
