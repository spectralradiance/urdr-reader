import { BookmarkPlus, FileAudio, Pause, Play } from 'lucide-react'
import { useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router'
import { savedCopyId } from '../../books/saved.ts'
import type { Article, Source } from '../../db/db.ts'
import { ReadingDialog } from '../../fylgja/features/topics/ReadingDialog.tsx'
import { useFields, useLibrary, useLibraryVersion } from '../../fylgja/library/LibraryContext.tsx'
import { tabsHeight } from '../../ui/tabs.ts'
import { listener, useListener } from '../listen/listener.ts'
import type { TranscriptJob } from '../listen/speechTypes.ts'
import { asHtml } from '../listen/transcriptText.ts'
import { pointUnder, useFollowing } from '../listen/useFollowing.ts'
import { offsetsToRange } from '../quotes/quotes.ts'
import type { Segment } from '../tts/segments.ts'
import { lengthOf, recordingOf, useHeard, useTranscript } from './episodes.ts'

const chip =
  'inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-surface-2 disabled:opacity-60'
const FOLLOW = 'urdr.follow-words'
/** After turning the wheel, the page isn't moved for this long. */
const LEFT_ALONE = 5000

/** An episode's page: listening, the show's notes, and its words when there are any. */
export function Episode({
  article,
  source,
  notes,
}: {
  article: Article
  source: Source | undefined
  notes: string
}) {
  const transcript = useTranscript(article)
  const { timings, html: shown, made } = transcript
  const heard = useHeard()?.get(article.id)
  const { recording: current, playing } = useListener()
  const on = current?.id === article.id
  const recording = useMemo(() => recordingOf(article, source, made), [article, source, made])
  const words = useMemo(() => (timings ? asHtml(timings) : ''), [timings])

  const [follow, setFollow] = useState(() => localStorage.getItem(FOLLOW) !== '0')
  const wordsRef = useRef<HTMLDivElement>(null)
  const scrolled = useRef(0)
  const keepInView = (s: Segment) => {
    const content = wordsRef.current
    if (!content || Date.now() - scrolled.current < LEFT_ALONE) return
    const rect = offsetsToRange(content, {
      start: { block: s.block, offset: s.start },
      end: { block: s.block, offset: s.end },
    })?.getBoundingClientRect()
    if (!rect) return
    if (rect.top < tabsHeight() + 136 || rect.bottom > window.innerHeight - 96)
      window.scrollBy({
        top: rect.top - window.innerHeight / 3,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      })
  }
  const following = useFollowing(wordsRef, words, {
    recording,
    timings: follow ? timings : null,
    onSentence: keepInView,
  })
  const playFrom = (e: MouseEvent) => {
    if (window.getSelection()?.toString() || (e.target as Element).closest('a')) return
    const at = wordsRef.current && pointUnder(wordsRef.current, e.clientX, e.clientY)
    if (at) following.playFrom(at)
  }

  if (!recording) return null
  const listening = on && playing
  const length = lengthOf(article, heard)
  return (
    <div onWheel={() => (scrolled.current = Date.now())}>
      <div className="mb-8 flex flex-wrap items-center gap-2 border-b border-border pb-6">
        <button
          type="button"
          onClick={() => (listening ? listener.pause() : void listener.play(recording))}
          className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg"
        >
          {listening ? (
            <Pause className="size-4" aria-hidden />
          ) : (
            <Play className="size-4" aria-hidden />
          )}
          {listening ? 'Pause' : heard && !heard.done && !on ? 'Go on listening' : 'Listen'}
        </button>
        {timings && (
          <button
            type="button"
            aria-pressed={follow}
            onClick={() => {
              localStorage.setItem(FOLLOW, follow ? '0' : '1')
              setFollow(!follow)
            }}
            className={`${chip} ${follow ? 'bg-surface-2' : 'text-muted'}`}
          >
            Follow the words
          </button>
        )}
        {timings && <SaveToLibrary article={article} source={source} transcript={transcript} />}
        {length && <span className="text-sm text-muted">{length}</span>}
      </div>

      {notes && (
        <div
          className="reader-content article-content"
          dangerouslySetInnerHTML={{ __html: notes }}
        />
      )}

      {transcript.enabled && (
        <section className="mt-10 border-t border-border pt-6" aria-labelledby="transcript">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="transcript" className="font-serif text-2xl">
              Transcript
            </h2>
            {made && (
              <button
                type="button"
                onClick={() => {
                  if (on) listener.stop()
                  void transcript.remove()
                }}
                className="text-xs text-muted underline hover:text-fg"
              >
                Remove it and its copy of the episode
              </button>
            )}
          </div>
          {timings ? (
            <>
              <p className="mb-6 text-sm text-muted">
                {made ? 'Written down by this computer, so names may be misspelled. ' : ''}
                {follow && 'Click a word to listen from there.'}
              </p>
              {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a shortcut for the pointer; the slider and skip buttons do the same from the keyboard */}
              <div
                ref={wordsRef}
                className={`reader-content article-content ${follow ? 'cursor-pointer' : ''}`}
                onClick={follow ? playFrom : undefined}
                dangerouslySetInnerHTML={{ __html: words }}
              />
            </>
          ) : transcript.loading ? (
            <p className="text-sm text-muted">Looking for the show’s own…</p>
          ) : (
            <>
              <MakeTranscript transcript={transcript} />
              {shown && (
                <div
                  className="reader-content article-content mt-6"
                  dangerouslySetInnerHTML={{ __html: shown }}
                />
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}

type Words = ReturnType<typeof useTranscript>

const STAGES: Record<TranscriptJob['stage'], string> = {
  waiting: 'Waiting for the one before it',
  episode: 'Copying the episode',
  starting: 'Getting ready',
  model: 'Downloading the speech model, this once',
  words: 'Writing down what’s said',
  done: 'Done',
  failed: 'It didn’t work',
}

function MakeTranscript({ transcript }: { transcript: Words }) {
  const { job, speech, html } = transcript
  const [error, setError] = useState<string | null>(null)
  if (job && job.stage !== 'failed') {
    const percent = Math.round(job.done * 100)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
        <progress
          max={1}
          value={job.stage === 'waiting' || job.stage === 'starting' ? undefined : job.done}
          className="h-1.5 w-40 accent-[var(--accent)]"
        />
        <span>
          {STAGES[job.stage]}
          {percent > 0 && ` (${percent}%)`}
        </span>
        <button
          type="button"
          onClick={() => void transcript.remove()}
          className="text-muted underline hover:text-fg"
        >
          Stop
        </button>
      </div>
    )
  }
  if (!speech) return null
  return (
    <div className="text-sm">
      <p className="text-muted">
        {html
          ? 'This is the show’s own, which doesn’t say when each word is spoken. '
          : 'The show doesn’t offer one. '}
        {speech.able ? (
          <>
            This computer can write one down to follow while you listen. Nothing is sent anywhere.
            {!speech.model && ' The first time, it downloads a speech model of 3 GB.'}
          </>
        ) : (
          <>
            This computer could write one down, with a free program called{' '}
            <a
              href="https://docs.astral.sh/uv/getting-started/installation/"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              uv
            </a>{' '}
            installed.
          </>
        )}
      </p>
      {speech.able && (
        <button
          type="button"
          onClick={() => {
            setError(null)
            transcript.make().catch((e: Error) => setError(e.message))
          }}
          className={`${chip} mt-3`}
        >
          <FileAudio className="size-4" aria-hidden />
          {job ? 'Try again' : 'Make a transcript'}
        </button>
      )}
      {(error ?? job?.error) && (
        <p role="alert" className="mt-2">
          It didn’t work: {error ?? job?.error}
        </p>
      )}
    </div>
  )
}

/** Puts the words and the recording among the library's resources, under topics. */
function SaveToLibrary({
  article,
  source,
  transcript,
}: {
  article: Article
  source: Source | undefined
  transcript: Words
}) {
  const library = useLibrary()
  useLibraryVersion()
  const fields = useFields()
  const [open, setOpen] = useState(false)
  const link = article.url ?? article.audio!.url
  const title = article.title ?? 'Untitled'
  const readings = library.readings()
  // Some shows give all their episodes one address.
  const saved = readings.find((r) => r.file && r.link === link && r.title === title)
  if (saved)
    return (
      <Link to={`/read/${savedCopyId(saved.file!)}`} className={chip}>
        In your library
      </Link>
    )
  const uses = (id: string) => readings.filter((r) => r.fields?.[id]?.length).length
  const group = fields.toSorted((a, b) => uses(b.id) - uses(a.id))[0]
  // Resources are found by topic, so without any there's nowhere to put it.
  if (!group || !transcript.timings) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={chip}>
        <BookmarkPlus className="size-4" aria-hidden /> Save to your library
      </button>
      {open && (
        <ReadingDialog
          group={group}
          start={{
            title,
            by: source?.title,
            kind: 'Podcast',
            link,
          }}
          saveCopy={() => transcript.keep(transcript.timings!)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}
