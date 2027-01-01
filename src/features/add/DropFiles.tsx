import { useState, type ReactNode } from 'react'
import { uploadFiles } from './uploads.ts'

/** A page that files can be dropped on, to add them as books. */
export function DropFiles({
  onDropped,
  children,
}: {
  onDropped?: () => void
  children: ReactNode
}) {
  const [dragging, setDragging] = useState(false)
  return (
    <div
      className="relative min-h-[60vh]"
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const files = [...e.dataTransfer.files]
        if (!files.length) return
        void uploadFiles(files)
        onDropped?.()
      }}
    >
      {children}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-bg/80 backdrop-blur-sm">
          <p className="rounded-xl border-2 border-dashed border-accent px-10 py-8 font-serif text-xl">
            Drop EPUBs, PDFs, Markdown or text files to add them
          </p>
        </div>
      )}
    </div>
  )
}
