import { BookOpen, FolderPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { CategoryPicker } from '../features/categories/CategoryPicker.tsx'
import { useEditions } from '../library/editions.ts'
import { copiesOf } from '../library/copies.ts'
import { useFields, useLibrary } from '../library/LibraryContext.tsx'
import type { ItemRow } from '../library/sqlIndex.ts'
import { BookFlag } from './BookFlag.tsx'
import { CopyBadges } from './CopyBadges.tsx'
import { ItemCover } from './ItemCover.tsx'
import { ProgressBar } from './ProgressEditor.tsx'
import { FieldChips } from './FieldPicker.tsx'
import { Stars } from './controls.tsx'
import { OWNERSHIP_LABEL, STATUS_LABEL } from './labels.ts'

export type ItemLayout = 'list' | 'covers'

/** Ticked items, when the user is choosing several. */
export interface Selection {
  ids: ReadonlySet<string>
  toggle: (id: string) => void
}

/** Items as links, each with a button to file it; or as a checklist when choosing several. */
export function ItemRows({
  items,
  layout = 'list',
  selection,
}: {
  items: ItemRow[]
  layout?: ItemLayout
  selection?: Selection
}) {
  const { pathname, search } = useLocation()
  const [filing, setFiling] = useState<string | null>(null)
  const { freeFor } = useEditions()
  const Entry = layout === 'covers' ? CoverEntry : ListEntry
  return (
    <>
      <ul
        className={
          layout === 'covers'
            ? 'mt-4 grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-x-4 gap-y-6 touch:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]'
            : 'mt-2 divide-y divide-[var(--border)]'
        }
      >
        {items.map((item) => (
          <li
            key={item.id}
            className={layout === 'covers' ? 'relative' : 'flex items-center gap-2'}
          >
            {selection ? (
              <label className="block min-w-0 flex-1 cursor-pointer rounded-md hover:bg-[var(--surface-2)]/40 has-checked:bg-[var(--surface-2)]">
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    aria-label={item.title}
                    checked={selection.ids.has(item.id)}
                    onChange={() => selection.toggle(item.id)}
                    className={
                      layout === 'covers' ? 'absolute top-2 left-2 z-1 size-5' : 'ml-2 size-4'
                    }
                  />
                  <Entry item={item} />
                </span>
              </label>
            ) : (
              <>
                <Link
                  to={`/item/${item.id}`}
                  state={{ from: pathname + search }}
                  className="block min-w-0 flex-1 rounded-md hover:bg-[var(--surface-2)]/40"
                >
                  <Entry item={item} />
                </Link>
                <BookFlag
                  id={item.id}
                  title={item.title}
                  best={item.best}
                  className={layout === 'covers' ? 'absolute top-1.5 left-1.5' : ''}
                />
                {(item.readerId || freeFor.has(item.id)) && (
                  <Link
                    to={
                      item.readerId ? `/read/${item.readerId}` : `/book/${freeFor.get(item.id)!.id}`
                    }
                    aria-label={`Read ${item.title}${item.readerId ? '' : ' in a free edition'}`}
                    title={item.readerId ? 'Read' : 'There’s a free edition to read here'}
                    className={`rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 hover:border-[var(--accent)] ${
                      item.readerId ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                    } ${layout === 'covers' ? 'absolute top-1.5 left-[2.7rem] touch:left-[3.15rem]' : ''}`}
                  >
                    <BookOpen aria-hidden size={16} />
                  </Link>
                )}
                <button
                  type="button"
                  aria-label={`Choose categories for ${item.title}`}
                  title="Choose categories"
                  onClick={() => setFiling(item.id)}
                  className={`rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--fg)] ${
                    // On a phone the title needs the room; the book's own page has this too.
                    layout === 'covers' ? 'absolute top-1.5 right-1.5' : 'touch:max-sm:hidden'
                  }`}
                >
                  <FolderPlus aria-hidden size={16} />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {filing && <CategoryPicker ids={[filing]} onClose={() => setFiling(null)} />}
    </>
  )
}

function CoverEntry({ item }: { item: ItemRow }) {
  return (
    <span className="block w-full">
      <ItemCover
        item={item}
        size={item.type === 'album' ? 'aspect-square w-full' : 'aspect-2/3 w-full pt-12'}
        byline={item.people.join(', ')}
      />
      <CopyBadges id={item.id} className="mt-1.5" />
      <span className="mt-1.5 line-clamp-2 text-sm leading-snug font-medium">{item.title}</span>
      <span className="line-clamp-1 text-xs text-[var(--muted)]">{item.people.join(', ')}</span>
    </span>
  )
}

function ListEntry({ item }: { item: ItemRow }) {
  const library = useLibrary()
  const listed = useFields().filter((f) => f.showInList)
  const saved = library.getItem(item.id)
  const values = saved?.fields
  // The copies themselves say it's owned.
  const shown = item.ownership === 'owned' && saved && copiesOf(saved).length > 0
  const hasValues = listed.some((f) => values?.[f.id])
  const state = [
    item.status !== 'none' && STATUS_LABEL[item.type][item.status],
    item.status === 'done' &&
      item.finished &&
      new Date(`${item.finished}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' }),
    item.ownership && !shown && OWNERSHIP_LABEL[item.ownership],
  ].filter(Boolean)
  return (
    <span className="flex w-full items-center gap-4 py-2.5">
      <ItemCover item={item} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{item.title}</span>
        <span className="block text-sm text-[var(--muted)]">
          {[item.people.join(', '), item.year].filter(Boolean).join(' · ')}
        </span>
        <CopyBadges id={item.id} className="mt-1" />
        {(item.rating || item.tags.length > 0 || hasValues) && (
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <Stars value={item.rating} />
            {item.tags.map((t) => (
              <span key={t} className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-xs">
                {t}
              </span>
            ))}
            <FieldChips fields={listed} values={values} />
          </span>
        )}
        {item.percent !== undefined && (
          <span className="mt-1.5 block max-w-48">
            <ProgressBar percent={item.percent} />
          </span>
        )}
        {state.length > 0 && (
          <span className="mt-1 block text-xs text-[var(--muted)]">{state.join(' · ')}</span>
        )}
      </span>
    </span>
  )
}
