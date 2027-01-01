import { X } from 'lucide-react'
import type { ReactNode } from 'react'

/** Opens the dialog, and closes it on a click outside the panel. */
function open(el: HTMLDialogElement | null) {
  if (!el) return
  if (!el.open) el.showModal()
  // Only the backdrop is the dialog element itself; the panel inside covers the rest.
  const onClick = (e: MouseEvent) => {
    if (e.target === el) el.close()
  }
  el.addEventListener('click', onClick)
  return () => el.removeEventListener('click', onClick)
}

/** A modal panel. Escape, the close button and a click outside it all close it. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <dialog
      ref={open}
      aria-label={title}
      onClose={onClose}
      className="window-no-drag m-auto w-[min(34rem,calc(100vw-2rem))] rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0 text-[var(--fg)] shadow-xl backdrop:bg-black/50"
    >
      <div className="flex max-h-[min(42rem,85dvh)] flex-col p-4">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={(e) => e.currentTarget.closest('dialog')?.close()}
            className="rounded-md p-1 text-[var(--muted)] hover:text-[var(--fg)]"
          >
            <X aria-hidden size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

/** Closes the dialog a button sits in. */
export function DoneButton() {
  return (
    <button
      type="button"
      onClick={(e) => e.currentTarget.closest('dialog')?.close()}
      className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)]"
    >
      Done
    </button>
  )
}
