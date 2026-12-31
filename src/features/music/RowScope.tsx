import { useRef } from 'react'
import { softLine } from './softLine.ts'
import { usePicture } from './usePicture.ts'

/** The sound of the song that's playing, drawn in its row. */
export function RowScope({ playing }: { playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  usePicture(canvas, softLine, playing)
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="size-full mask-x-from-90% mask-x-to-100% motion-reduce:hidden"
    />
  )
}
