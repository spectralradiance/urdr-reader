import { lazy, Suspense } from 'react'
import { hasFormatting } from './hasFormatting.ts'

/** Large, so it's fetched only once there's something to write in, or drawn with more than words. */
const MarkdownEditor = lazy(async () => ({
  default: (await import('@norn-apps/markdown-editor')).MarkdownEditor,
}))

/** A field for Markdown, drawn as it's typed. */
export const MarkdownField = ({
  label,
  value,
  onChange,
  placeholder,
  className = '',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** How tall it is at least. */
  className?: string
}) => {
  const frame = `flex cursor-text flex-col rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm ${className}`
  return (
    <Suspense fallback={<div className={frame} />}>
      <MarkdownEditor
        label={label}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`notes-editor focus-within:outline-2 focus-within:outline-[var(--accent)] ${frame}`}
      />
    </Suspense>
  )
}

/** Markdown to read. Plain words are only words, as a page may have hundreds of these. */
export function MarkdownText({
  label,
  text,
  className = '',
}: {
  label: string
  text: string
  className?: string
}) {
  const plain = <p className={`whitespace-pre-wrap ${className}`}>{text}</p>
  if (!hasFormatting(text)) return plain
  return (
    <Suspense fallback={plain}>
      <MarkdownEditor
        label={label}
        value={text}
        onChange={() => {}}
        readOnly
        className={`notes-editor ${className}`}
      />
    </Suspense>
  )
}
