import { LoaderCircle, Pause, Play } from 'lucide-react'
import { usePlayer } from './player.ts'

/** What the main button does: play, pause, or wait for a song that's still being downloaded. */
export function PlayIcon({ className }: { className: string }) {
  const { playing, waiting } = usePlayer()
  if (waiting)
    return <LoaderCircle className={`${className} motion-safe:animate-spin`} aria-hidden />
  return playing ? (
    <Pause className={className} aria-hidden />
  ) : (
    <Play className={className} aria-hidden />
  )
}
