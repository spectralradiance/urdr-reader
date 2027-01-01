import { BookMarked, Cloud, HardDrive, Play, Tablet } from 'lucide-react'
import { copiesOf, type CopyKind } from '../library/copies.ts'
import { useLibrary } from '../library/LibraryContext.tsx'
import { COPY_LABEL } from './labels.ts'

const ICONS = {
  physical: BookMarked,
  'google-play': Play,
  kobo: Tablet,
  local: HardDrive,
  drive: Cloud,
} satisfies Record<CopyKind, unknown>

/**
 * Which copies of a book the user has. A physical one is filled in and the digital ones are
 * outlined, so the two are told apart before the words are read.
 */
export function CopyBadges({
  id,
  places = false,
  className = '',
}: {
  id: string
  /** Say the shelf or the account as well, where there's room. */
  places?: boolean
  className?: string
}) {
  const item = useLibrary().getItem(id)
  const copies = item ? copiesOf(item) : []
  if (copies.length === 0) return null
  return (
    <span className={`flex flex-wrap gap-1 ${className}`}>
      <span className="sr-only">Your copies:</span>
      {copies.map(({ kind, places: at }) => {
        const Icon = ICONS[kind]
        return (
          <span
            key={kind}
            title={at.join(', ') || undefined}
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] leading-none font-medium ${
              kind === 'physical'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'border-[var(--muted)] text-[var(--fg)]'
            }`}
          >
            <Icon aria-hidden size={12} />
            {places && at.length > 0 ? at.join(', ') : COPY_LABEL[kind]}
          </span>
        )
      })}
    </span>
  )
}
