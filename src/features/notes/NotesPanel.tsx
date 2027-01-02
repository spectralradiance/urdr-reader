import { MarkdownEditor, type MarkdownEditorHandle } from '@norn-apps/markdown-editor'
import { useLiveQuery } from 'dexie-react-hooks'
import { MapPin, X } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { BookManifest } from '../../books/types.ts'
import { db } from '../../db/db.ts'
import { useLibrary, useLibraryVersion } from '../../fylgja/library/LibraryContext.tsx'
import { authorName, displayHeading, shortTitle } from '../../lib/format.ts'
import { MarkdownText } from './Markdown.tsx'
import { joinNotes, notesPanel, useNotesPanel } from './panel.ts'

const SAVE_AFTER_MS = 800

/**
 * Notes beside the page. They're the book's own "Notes for yourself" in the library, so they're
 * on its page there too, and sync with it.
 */
export function NotesPanel({ book, place }: { book: BookManifest; place: string }) {
  const { width } = useNotesPanel()
  const [view, setView] = useState<'notes' | 'quotes'>('notes')
  const quotes = useLiveQuery(
    () => db.quotes.where('bookId').equals(book.id).sortBy('createdAt'),
    [book.id],
  )
  const ordered = quotes?.toSorted(
    (a, b) =>
      a.chapterIndex - b.chapterIndex ||
      a.start.block - b.start.block ||
      a.start.offset - b.start.offset,
  )

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const edge = e.currentTarget
    edge.setPointerCapture(e.pointerId)
    const move = (m: PointerEvent) => notesPanel.resize(window.innerWidth - m.clientX)
    edge.addEventListener('pointermove', move)
    edge.addEventListener(
      'lostpointercapture',
      () => edge.removeEventListener('pointermove', move),
      {
        once: true,
      },
    )
  }

  const tab = (name: typeof view, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === name}
      onClick={() => setView(name)}
      className={`rounded-full px-3 py-1.5 text-sm ${view === name ? 'bg-surface-2 font-medium' : 'text-muted hover:text-fg'}`}
    >
      {label}
    </button>
  )

  return (
    <aside
      aria-label="Notes on this book"
      className="window-no-drag fixed top-0 right-0 bottom-0 z-30 flex flex-col border-l border-border bg-surface"
      style={{ width, maxWidth: '100vw' }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Width of the notes"
        aria-valuenow={width}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a separator that moves is a control
        tabIndex={0}
        onPointerDown={startDrag}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') notesPanel.resize(width + 24)
          else if (e.key === 'ArrowRight') notesPanel.resize(width - 24)
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
        className="absolute inset-y-0 -left-1 z-10 w-2 touch:-left-3 touch:w-6 cursor-col-resize touch-none hover:bg-accent/30 focus-visible:bg-accent/30"
      />
      <div className="window-drag flex h-14 shrink-0 items-center gap-1 border-b border-border pr-[max(0.5rem,var(--window-right))] pl-2">
        <div role="tablist" aria-label="Notes and quotes" className="flex flex-1 gap-1">
          {tab('notes', 'Notes')}
          {tab('quotes', `Quotes${quotes?.length ? ` ${quotes.length}` : ''}`)}
        </div>
        <button
          type="button"
          onClick={notesPanel.close}
          className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
          aria-label="Close notes"
          title="Close notes (n)"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      {/* Kept while the quotes show, so what was typed and the cursor stay put. */}
      <div className={view === 'notes' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
        <NotesEditor key={book.id} book={book} place={place} onIncoming={() => setView('notes')} />
      </div>
      {view === 'quotes' && (
        <ul className="flex-1 space-y-3 overflow-y-auto p-3">
          {ordered?.length === 0 && (
            <li className="p-1 text-sm text-muted">
              Select a passage in the book and choose Save quote to keep it here.
            </li>
          )}
          {ordered?.map((q) => (
            <li key={q.id} className="rounded-lg border border-border bg-bg p-3">
              <Link
                to={`/read/${book.id}/${q.chapterIndex}`}
                state={{
                  restore: {
                    bookId: book.id,
                    chapterIndex: q.chapterIndex,
                    ...q.start,
                    percent: 0,
                    updatedAt: 0,
                  },
                }}
                className="block text-sm leading-relaxed whitespace-pre-line hover:text-accent"
              >
                {q.text}
              </Link>
              <p className="mt-1.5 text-xs text-muted">{displayHeading(q.chapterTitle)}</p>
              {q.note && <MarkdownText label="Your note" text={q.note} className="mt-2 text-sm" />}
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}

function NotesEditor({
  book,
  place,
  onIncoming,
}: {
  book: BookManifest
  place: string
  onIncoming: () => void
}) {
  const library = useLibrary()
  useLibraryVersion()
  const { incoming } = useNotesPanel()
  const stored = library.readable().get(book.id)?.notes ?? ''
  const editor = useRef<MarkdownEditorHandle>(null)
  /** What the user has typed and the library hasn't taken yet. Null when there's nothing. */
  const [draft, setDraft] = useState<string | null>(null)
  const unsaved = useRef<{ text: string; timer: number } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const text = draft ?? stored

  const save = useCallback(async () => {
    const waiting = unsaved.current
    if (!waiting) return
    window.clearTimeout(waiting.timer)
    unsaved.current = null
    try {
      // A book opened a moment ago, or taken out of the library, may have no page there.
      const id = await library.linkReadable({
        bookId: book.id,
        title: shortTitle(book.title),
        authors: book.authors.map(authorName),
      })
      if ((library.getItem(id)?.notes ?? '') !== waiting.text)
        await library.update(id, { notes: waiting.text })
      setProblem(null)
      // Typing may have gone on meanwhile.
      if (!unsaved.current) setDraft(null)
    } catch (e) {
      unsaved.current ??= waiting
      setProblem(e instanceof Error ? e.message : String(e))
    }
  }, [library, book])

  const type = useCallback(
    (next: string) => {
      setDraft(next)
      window.clearTimeout(unsaved.current?.timer)
      unsaved.current = {
        text: next,
        timer: window.setTimeout(() => void save(), SAVE_AFTER_MS),
      }
    },
    [save],
  )

  useEffect(() => {
    const onHide = () => void save()
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      void save()
    }
  }, [save])

  const add = (piece: string) => {
    type(joinNotes(unsaved.current?.text ?? text, piece))
    // Once the editor has it, and is on show.
    requestAnimationFrame(() => editor.current?.focusEnd())
  }

  const receive = useEffectEvent((piece: string) => {
    notesPanel.received()
    onIncoming()
    add(piece)
  })
  useEffect(() => {
    if (incoming !== null) receive(incoming)
  }, [incoming])

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto" onBlur={() => void save()}>
        <MarkdownEditor
          ref={editor}
          value={text}
          onChange={type}
          label="Notes"
          placeholder="Write as you read. These are kept with the book in your catalogue."
          className="notes-editor flex min-h-full cursor-text flex-col p-4 font-serif text-[15px] leading-relaxed"
        />
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-border px-2 py-1.5 text-xs text-muted">
        <button
          type="button"
          onClick={() => add(`${place}\n`)}
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 hover:bg-surface-2 hover:text-fg"
          title={`Add “${place}”`}
        >
          <MapPin className="size-3.5" aria-hidden /> Add this place
        </button>
        <span role="status" className="ml-auto pr-2">
          {problem ? `Not saved: ${problem}` : draft !== null ? 'Saving…' : stored ? 'Saved' : ''}
        </span>
      </div>
    </>
  )
}
