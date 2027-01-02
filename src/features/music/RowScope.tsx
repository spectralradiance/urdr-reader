import { useRef } from 'react'
import { pulseLine } from './pulseLine.ts'
import { usePicture } from './usePicture.ts'

/** A line that pulses with the song that's playing, in its row. */
export function RowScope({ playing }: { playing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  usePicture(canvas, pulseLine, playing)
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="size-full mask-x-from-90% mask-x-to-100% motion-reduce:hidden"
    />
  )
}
