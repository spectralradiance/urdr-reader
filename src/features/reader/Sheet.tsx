import { X } from 'lucide-react'

/** A panel that slides in from one side, over a dimmed backdrop. */
export function Sheet({
  side,
  title,
  onClose,
  children,
}: {
  side: 'left' | 'right'
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="window-no-drag fixed inset-0 z-40" role="dialog" aria-label={title}>
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the backdrop; Escape and the Close button close the sheet from the keyboard */}
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div
        className={`absolute inset-y-0 ${side === 'left' ? 'left-0' : 'right-0'} flex w-[min(380px,90vw)] flex-col border-border bg-bg shadow-xl ${side === 'left' ? 'border-r' : 'border-l'}`}
      >
        <div
          className={`flex h-14 shrink-0 items-center justify-between border-b border-border px-4 ${side === 'left' ? 'pl-[max(1rem,var(--window-left))]' : 'pr-[max(1rem,var(--window-right))]'}`}
        >
          <h2 className="font-medium">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
            aria-label="Close"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">{children}</div>
      </div>
    </div>
  )
}
