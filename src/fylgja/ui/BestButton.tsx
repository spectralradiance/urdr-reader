import { Flag } from 'lucide-react'
import { useState } from 'react'
import { useLibrary } from '../library/LibraryContext.tsx'

/** Flags something as one of the best, or takes the flag off, in one click. */
export function BestButton({
  item,
  className = '',
}: {
  item: { id: string; title: string; best?: boolean }
  className?: string
}) {
  const library = useLibrary()
  const [failed, setFailed] = useState(false)
  const best = item.best ?? false
  return (
    <button
      type="button"
      aria-pressed={best}
      aria-label={`${item.title} is one of the best`}
      title={
        failed ? 'That couldn’t be saved' : best ? 'One of the best' : 'Flag as one of the best'
      }
      onClick={() =>
        library.update(item.id, { best: !best }).then(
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
