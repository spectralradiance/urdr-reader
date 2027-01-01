import { ArrowLeft, Download, Rss, Trash2, Upload } from 'lucide-react'
import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { db, type ContentFilter, type FilterField, type Source } from '../../db/db.ts'
import {
  exportOpml,
  importSources,
  refreshAll,
  removeSource,
  setSourceTags,
} from '../../feeds/engine.ts'
import { describeFilter, FILTER_FIELDS } from '../../feeds/filters.ts'
import { useFilters, useSources, useTags } from '../../feeds/hooks.ts'
import { parseOpml } from '../../feeds/opml.ts'
import { sourcePath } from '../../feeds/paths.ts'
import { Spinner } from '../../ui/AppShell.tsx'
import { SubstackProfileImport } from './SubstackProfileImport.tsx'

const input =
  'rounded-md border border-border bg-bg px-2.5 py-1.5 text-sm focus:border-accent focus:outline-none'

/** Sources and their tags, filter rules, and OPML import and export. */
export function ManagePage() {
  const sources = useSources()
  const { hash } = useLocation()
  const [params] = useSearchParams()

  // Jump to #filters or #import once the page has content to scroll to.
  const ready = sources !== undefined
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [ready, hash])

  if (!sources) return <Spinner />
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/feeds" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> Feeds
      </Link>
      <h1 className="mt-4 font-serif text-3xl">Manage feeds</h1>

      <Section id="sources" title="Sources and tags">
        {sources.length === 0 ? (
          <p className="text-sm text-muted">You don't follow any feeds yet.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">
              Tags group sources in the sidebar and can scope filters. Separate them with commas.
            </p>
            <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
              {sources.map((s) => (
                <SourceRow key={s.id} source={s} />
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section id="filters" title="Filters">
        <p className="mb-3 text-sm text-muted">
          Hide articles you don't want to see, or show only the ones you do. Rules apply everywhere
          unless you limit them to a tag or a source.
        </p>
        <FilterList sources={sources} />
        <FilterForm sources={sources} />
      </Section>

      <Section id="substack" title="From a Substack profile">
        <p className="mb-3 text-sm text-muted">
          Paste someone's Substack profile, yours included, to follow the publications it lists
          under Reads. No sign-in: only publications they show publicly appear.
        </p>
        <SubstackProfileImport
          sources={sources}
          initialHandle={params.get('substack') ?? undefined}
        />
      </Section>

      <Section id="import" title="Import and export">
        <p className="mb-3 text-sm text-muted">
          OPML is the file other feed readers use to move subscriptions. Folders in an imported file
          become tags; an export keeps tags in each feed's category.
        </p>
        <OpmlTools count={sources.length} />
      </Section>
    </div>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="mt-10 scroll-mt-20">
      <h2 className="mb-2 font-serif text-xl">{title}</h2>
      {children}
    </section>
  )
}

function SourceRow({ source: s }: { source: Source }) {
  const [tags, setTags] = useState(s.tags.join(', '))
  // Follow outside changes (an OPML import adding tags) unless the field is being edited.
  const [editing, setEditing] = useState(false)
  const shown = editing ? tags : s.tags.join(', ')

  // Reads the input itself: state can lag a keystroke behind when blur follows input.
  const save = (value: string) => {
    setEditing(false)
    void setSourceTags(s.id, value.split(','))
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3 text-sm">
      {s.icon ? (
        <img src={s.icon} alt="" className="size-5 shrink-0 rounded-sm" loading="lazy" />
      ) : (
        <Rss className="size-5 shrink-0 text-muted" aria-hidden />
      )}
      <div className="min-w-0 flex-1 basis-48">
        <Link to={sourcePath(s)} className="block truncate font-medium hover:underline">
          {s.title}
        </Link>
        <p className="truncate text-xs text-muted">{s.feedUrl}</p>
        {s.lastError && (
          <p className="text-xs text-red-600 dark:text-red-400">Last refresh: {s.lastError}</p>
        )}
      </div>
      <input
        value={shown}
        onFocus={() => {
          setTags(s.tags.join(', '))
          setEditing(true)
        }}
        onChange={(e) => setTags(e.target.value)}
        onBlur={(e) => save(e.currentTarget.value)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        placeholder="Tags"
        aria-label={`Tags for ${s.title}`}
        className={`${input} w-48`}
      />
      <button
        type="button"
        onClick={() => {
          if (confirm(`Unfollow ${s.title}? Its saved articles are removed too.`))
            void removeSource(s.id)
        }}
        className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
        aria-label={`Unfollow ${s.title}`}
        title="Unfollow"
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    </li>
  )
}

function FilterList({ sources }: { sources: Source[] }) {
  const filters = useFilters()
  const byId = new Map(sources.map((s) => [s.id, s]))
  if (!filters?.length) return null
  return (
    <ul className="mb-4 divide-y divide-border rounded-lg border border-border bg-surface">
      {filters.map((f) => (
        <li key={f.id} className="flex items-center gap-3 p-3 text-sm">
          <input
            type="checkbox"
            checked={f.enabled}
            onChange={(e) => db.filters.update(f.id, { enabled: e.target.checked })}
            aria-label="Rule enabled"
            className="size-4 accent-[var(--accent)]"
          />
          <span className={`min-w-0 flex-1 ${f.enabled ? '' : 'text-muted line-through'}`}>
            {describeFilter(f, byId)}
            {f.caseSensitive && <span className="text-muted"> · case-sensitive</span>}
          </span>
          <button
            type="button"
            onClick={() => db.filters.delete(f.id)}
            className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"
            aria-label="Delete rule"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}

function FilterForm({ sources }: { sources: Source[] }) {
  const tags = useTags()
  const [op, setOp] = useState<ContentFilter['op']>('not_contains')
  const [field, setField] = useState<FilterField>('any')
  const [value, setValue] = useState('')
  const [scope, setScope] = useState('all')
  const [caseSensitive, setCaseSensitive] = useState(false)

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!value.trim()) return
    const [kind, ...rest] = scope.split(':')
    const target = rest.join(':')
    await db.filters.add({
      id: crypto.randomUUID(),
      field,
      op,
      value: value.trim(),
      caseSensitive,
      scope:
        kind === 'tag'
          ? { kind: 'tag', tag: target }
          : kind === 'source'
            ? { kind: 'source', sourceId: target }
            : { kind: 'all' },
      enabled: true,
      createdAt: Date.now(),
    })
    setValue('')
  }

  return (
    <form
      onSubmit={add}
      className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border p-3 text-sm"
    >
      <select
        value={op}
        onChange={(e) => setOp(e.target.value as ContentFilter['op'])}
        className={input}
        aria-label="Hide or show only"
      >
        <option value="not_contains">Hide</option>
        <option value="contains">Show only</option>
      </select>
      <span>articles where</span>
      <select
        value={field}
        onChange={(e) => setField(e.target.value as FilterField)}
        className={input}
        aria-label="Field"
      >
        {(Object.keys(FILTER_FIELDS) as FilterField[]).map((k) => (
          <option key={k} value={k}>
            {k === 'any' ? 'anything' : FILTER_FIELDS[k].toLowerCase()}
          </option>
        ))}
      </select>
      <span>contains</span>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="word or phrase"
        aria-label="Word or phrase"
        className={`${input} min-w-0 flex-1 basis-32`}
      />
      <select
        value={scope}
        onChange={(e) => setScope(e.target.value)}
        className={input}
        aria-label="Applies to"
      >
        <option value="all">in all feeds</option>
        {tags?.map((t) => (
          <option key={t} value={`tag:${t}`}>
            in #{t}
          </option>
        ))}
        {sources.map((s) => (
          <option key={s.id} value={`source:${s.id}`}>
            in {s.title}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-1.5 text-muted">
        <input
          type="checkbox"
          checked={caseSensitive}
          onChange={(e) => setCaseSensitive(e.target.checked)}
          className="size-4 accent-[var(--accent)]"
        />
        Match case
      </label>
      <button
        type="submit"
        disabled={!value.trim()}
        className="ml-auto rounded-md bg-accent px-3 py-1.5 font-medium text-accent-fg disabled:opacity-50"
      >
        Add rule
      </button>
    </form>
  )
}

/** Saves every source as an OPML file. */
async function downloadOpml() {
  const blob = new Blob([await exportOpml()], { type: 'text/x-opml' })
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: 'urdr-feeds.opml' })
  a.click()
  URL.revokeObjectURL(url)
}

function OpmlTools({ count }: { count: number }) {
  const [message, setMessage] = useState<string | null>(null)

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const entries = parseOpml(await file.text(), new DOMParser())
      if (!entries.length) {
        setMessage('No feeds found in that file.')
        return
      }
      const added = await importSources(entries)
      const existing = entries.length - added
      setMessage(
        `Added ${added} ${added === 1 ? 'feed' : 'feeds'}` +
          (existing ? `; ${existing} you already followed got its tags.` : '.') +
          (added ? ' Fetching them now.' : ''),
      )
      if (added) void refreshAll()
    } catch (err) {
      setMessage((err as Error).message)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 text-sm">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 hover:bg-surface-2">
          <Upload className="size-4" aria-hidden /> Import OPML
          <input
            type="file"
            accept=".opml,.xml,text/x-opml,text/xml,application/xml"
            onChange={onImport}
            className="sr-only"
          />
        </label>
        <button
          type="button"
          onClick={downloadOpml}
          disabled={count === 0}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 hover:bg-surface-2 disabled:opacity-50"
        >
          <Download className="size-4" aria-hidden /> Export OPML
        </button>
      </div>
      {message && <p className="mt-2 text-sm text-muted">{message}</p>}
    </div>
  )
}
