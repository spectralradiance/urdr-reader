import { Flag } from 'lucide-react'
import { useState } from 'react'

/** Flags something as one of the best, or takes the flag off, in one click. */
export function BestButton({
  name,
  best = false,
  onSet,
  className = '',
}: {
  name: string
  best?: boolean
  onSet: (best: boolean) => Promise<unknown>
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  return (
    <button
      type="button"
      aria-pressed={best}
      aria-label={`${name} is one of the best`}
      title={
        failed ? 'That couldn’t be saved' : best ? 'One of the best' : 'Flag as one of the best'
      }
      onClick={() =>
        onSet(!best).then(
          () => setFailed(false),
          () => setFailed(true),
        )
      }
      className={`rounded-md border bg-[var(--surface)] p-2 hover:border-[var(--accent)] ${
        best
          ? 'border-[var(--accent)] text-[var(--accent)]'
          : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--fg)]'
      } ${className}`}
    >
      <Flag aria-hidden size={16} fill={best ? 'currentColor' : 'none'} />
    </button>
  )
}
