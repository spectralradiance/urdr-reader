import { BookUp, Check, CircleAlert, FolderOpen, LoaderCircle } from 'lucide-react'
import { useRef } from 'react'
import { Link } from 'react-router'
import { BOOK_FILE_ACCEPT } from '../../books/local.ts'
import { clearUploads, uploadFiles, uploadFolder, useUploads, type Upload } from './uploads.ts'

/** Choosing files of the user's own, and how each of them is getting on. */
export function UploadFiles() {
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const uploads = useUploads()
  const tally = (state: Upload['state']) => uploads.filter((u) => u.state === state).length
  const left = tally('working')

  return (
    <section
      aria-labelledby="upload"
      className="rounded-lg border border-dashed border-border px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 id="upload" className="font-medium">
            Upload your files
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            DRM-free EPUBs, PDFs, Markdown or text. You can also drop them anywhere on this page.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => folderInput.current?.click()}
            disabled={left > 0}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-medium hover:border-accent disabled:opacity-60"
          >
            <FolderOpen className="size-4" aria-hidden /> Choose a folder
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90"
          >
            <BookUp className="size-4" aria-hidden /> Choose files
          </button>
        </div>
      </div>
      <input
        ref={(el) => {
          folderInput.current = el
          if (el) el.webkitdirectory = true
        }}
        type="file"
        hidden
        onChange={(e) => {
          void uploadFolder([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <input
        ref={fileInput}
        type="file"
        accept={BOOK_FILE_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          void uploadFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />

      {uploads.length > 1 && (
        <p aria-live="polite" className="mt-4 text-sm text-muted">
          {left > 0 && `${left} of ${uploads.length} still to read · `}
          {tally('added')} added
          {tally('exists') > 0 && ` · ${tally('exists')} already here`}
          {tally('error') > 0 && ` · ${tally('error')} couldn’t be opened`}
        </p>
      )}
      {uploads.length > 0 && (
        <ul className="mt-2 max-h-96 space-y-1.5 overflow-y-auto border-t border-border pt-3 text-sm">
          {uploads.map((u) => (
            <li key={u.key} className="flex items-start gap-2">
              {u.state === 'working' ? (
                <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-muted" />
              ) : u.state === 'error' ? (
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" />
              ) : (
                <Check className="mt-0.5 size-4 shrink-0 text-accent" />
              )}
              <span className="min-w-0">
                {u.bookId ? (
                  <Link
                    to={`/book/${u.bookId}`}
                    state={{ from: '/add' }}
                    className="font-medium hover:underline"
                  >
                    {u.name}
                  </Link>
                ) : (
                  <span className="font-medium break-all">{u.name}</span>
                )}
                {u.state === 'working' && <span className="text-muted"> · reading…</span>}
                {u.state === 'added' && <span className="text-muted"> · added</span>}
                {u.message && <span className="block text-muted">{u.message}</span>}
              </span>
            </li>
          ))}
          {left === 0 && (
            <li>
              <button type="button" onClick={clearUploads} className="text-xs text-muted underline">
                Dismiss
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  )
}
