import { ArrowDownUp, FolderPlus, LayoutGrid, List, Pencil, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { COPY_FILTERS, type CopyFilter } from '../../library/copies.ts'
import type { CategoryRef, ItemPatch } from '../../library/library.ts'
import {
  useFields,
  useItems,
  useLibrary,
  useLibraryVersion,
  useTags,
} from '../../library/LibraryContext.tsx'
import {
  ANY_OPTION,
  SORTS,
  type ItemFilter,
  type ItemRow,
  type Sort,
} from '../../library/sqlIndex.ts'
import {
  MEDIA_TYPES,
  OWNERSHIPS,
  STATUSES,
  type Ownership,
  type Status,
} from '../../model/types.ts'
import { MEDIA_LABELS } from '../../sources/index.ts'
import { fieldFilter } from '../../ui/FieldFilters.tsx'
import { ItemRows, type ItemLayout, type Selection } from '../../ui/ItemRows.tsx'
import { fieldClass } from '../../ui/controls.tsx'
import { COPY_LABEL, OWNERSHIP_LABEL, STATUS_LABEL_ANY } from '../../ui/labels.ts'
import { BookPicker } from '../categories/BookPicker.tsx'
import { CategoryPicker } from '../categories/CategoryPicker.tsx'
import { EditCategory } from '../categories/EditCategory.tsx'
import { NewCategory } from '../categories/NewCategory.tsx'
import { categoryUrl } from '../categories/categoryUrl.ts'
import { BUILT_IN, BY_TAG, categoriesIn, groupItems, type Shelf } from './grouping.ts'
import { ReadingNow } from './ReadingNow.tsx'
import { Sidebar } from './Sidebar.tsx'

const SORT_LABEL: Record<Sort, string> = {
  added: 'Recently added',
  title: 'Title',
  author: 'Author',
  recent: 'Recently read',
  finished: 'Date finished',
  rating: 'Rating',
  year: 'Year',
  pages: 'Length',
}

/** The copies most often asked about, beside the search; every kind is in the sidebar. */
const COPY_MENU: readonly CopyFilter[] = ['have', 'need-local', 'none']

const LAYOUT_KEY = 'urdr.library.layout'

function savedLayout(): ItemLayout {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'covers' ? 'covers' : 'list'
  } catch {
    return 'list'
  }
}

const pick = <T extends string>(values: readonly T[], v: string | null): T | undefined =>
  values.includes(v as T) ? (v as T) : undefined

const quiet =
  'inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] px-3 py-2 text-sm hover:border-[var(--accent)]'
const primary =
  'inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-60'

export function LibraryPage() {
  const library = useLibrary()
  const version = useLibraryVersion()
  const everything = useItems()
  const tags = useTags()
  const fields = useFields()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [layout, setLayout] = useState(savedLayout)
  const [dialog, setDialog] = useState<'new' | 'books' | 'edit' | null>(null)
  /** The items ticked, or null when not choosing any. */
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null)

  const filter: ItemFilter = {
    type: pick(MEDIA_TYPES, params.get('type')),
    status: pick(STATUSES, params.get('status')),
    personCategory: params.get('cat') || undefined,
    ownership: pick(OWNERSHIPS, params.get('own')),
    copy: pick(COPY_FILTERS, params.get('copy')),
    fields: fieldFilter(params, fields),
    tag: params.get('tag') || undefined,
    best: params.get('best') === '1' || undefined,
    readable: params.get('here') === '1' || undefined,
    text: params.get('q') || undefined,
    sort: pick(SORTS, params.get('sort')),
    reverse: params.get('dir') === 'back' || undefined,
  }
  // Re-run on every render: the query is a few milliseconds of SQLite, and `version`
  // above re-renders this page whenever the library changes.
  void version
  // Albums have pages of their own under Music, and are here only when asked for.
  const shownHere = (i: ItemRow) => filter.type === 'album' || i.type !== 'album'
  const items = library.query(filter).filter(shownHere)
  const total = everything.filter(shownHere).length

  /** The group whose categories the books are laid out under; undefined for one plain list. */
  const grouping = [
    { id: BY_TAG, options: tags.map((t) => t.name) },
    ...fields.map((f) => ({ id: f.id, options: f.options })),
  ].find((g) => g.id === params.get('group'))
  const builtIn = BUILT_IN.find((g) => g.id === params.get('group'))
  /** What's chosen within that same group, which leaves just the one heading. */
  const within = grouping?.id === BY_TAG ? filter.tag : filter.fields?.[grouping?.id ?? '']
  const narrowed = items.length < total
  const laidOut =
    (builtIn && groupItems(items, builtIn.headings, builtIn.of(library))) ??
    (grouping &&
      groupItems(
        items,
        within && within !== ANY_OPTION
          ? grouping.options.filter((o) => o.toLowerCase() === within.toLowerCase())
          : grouping.options,
        categoriesIn(library, grouping.id),
      ))
  const shelves = laidOut?.filter(
    (s) =>
      s.items.length > 0 ||
      // Empty headings show where books are wanting, but only get in the way of a search.
      (s.name !== null && !narrowed && !builtIn),
  )

  const set = (name: string, value: string | undefined) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next, { replace: true })
  }

  if (everything.length === 0)
    return (
      <p className="text-[var(--muted)]">
        Your library is empty.{' '}
        <Link to="/search" className="underline">
          Search for something
        </Link>{' '}
        to add it,{' '}
        <Link to="/add" className="underline">
          add one by hand
        </Link>
        , or{' '}
        <Link to="/import" className="underline">
          import your Goodreads or another list
        </Link>
        . Books you open in Urdr are added by themselves.
      </p>
    )

  /** The categories being looked at. With exactly one, the page is about it. */
  const categories: (CategoryRef & { param: string; group?: string })[] = [
    ...(filter.tag
      ? [
          {
            param: 'tag',
            name:
              tags.find((t) => t.name.toLowerCase() === filter.tag!.toLowerCase())?.name ??
              filter.tag,
          },
        ]
      : []),
    ...fields.flatMap((f) => {
      const name = filter.fields?.[f.id]
      return name && name !== ANY_OPTION
        ? [{ param: `f.${f.id}`, fieldId: f.id, name, group: f.name }]
        : []
    }),
  ]
  const category = categories.length === 1 ? categories[0] : undefined

  const chips = [
    ...(category ? [] : categories.map((c) => ({ param: c.param, label: c.name }))),
    ...(filter.type ? [{ param: 'type', label: MEDIA_LABELS[filter.type].plural }] : []),
    ...(filter.status ? [{ param: 'status', label: STATUS_LABEL_ANY[filter.status] }] : []),
    ...(filter.ownership ? [{ param: 'own', label: OWNERSHIP_LABEL[filter.ownership] }] : []),
    ...(filter.copy ? [{ param: 'copy', label: COPY_LABEL[filter.copy] }] : []),
    ...(filter.best ? [{ param: 'best', label: 'Favorites' }] : []),
    ...(filter.readable ? [{ param: 'here', label: 'Can be read here' }] : []),
    ...(filter.personCategory ? [{ param: 'cat', label: `Author: ${filter.personCategory}` }] : []),
  ]

  const filterKey = [...params].filter(([k]) => !['q', 'sort', 'dir', 'group'].includes(k)).join()

  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
  }

  const newCategory = () => setDialog('new')

  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
      <aside>
        {/* A new one for each choice, so it folds away and shows the books. */}
        <details
          key={filterKey}
          className="mb-4 rounded-md border border-[var(--border)] p-3 touch:py-1 lg:hidden"
        >
          <summary className="cursor-pointer text-sm font-medium">Browse categories</summary>
          <div className="mt-3">
            <Sidebar onNewCategory={newCategory} folded />
          </div>
        </details>
        <div className="hidden lg:sticky lg:top-[calc(4.5rem+var(--tabs)+var(--music,0px))] lg:block lg:max-h-[calc(100dvh-5.5rem-var(--tabs)-var(--music,0px))] lg:overflow-y-auto lg:pr-2">
          <Sidebar onNewCategory={newCategory} />
        </div>
      </aside>

      <section aria-label="Books and other items" className="min-w-0">
        {!category && !filter.text && chips.length === 0 && !chosen && <ReadingNow />}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {category?.group && <p className="text-xs text-[var(--muted)]">{category.group}</p>}
            <h1 className="text-2xl font-semibold">{category?.name ?? 'Your books'}</h1>
            <p className="text-sm text-[var(--muted)]" aria-live="polite">
              {items.length === total
                ? `${total} ${total === 1 ? 'item' : 'items'}`
                : `${items.length} of ${total}`}
              {category && (
                <button
                  type="button"
                  className="ml-2 underline"
                  onClick={() => set(category.param, undefined)}
                >
                  Show all
                </button>
              )}
            </p>
          </div>
          {category ? (
            <span className="flex gap-2">
              <button type="button" className={quiet} onClick={() => setDialog('edit')}>
                <Pencil aria-hidden size={16} />
                Edit
              </button>
              <button type="button" className={primary} onClick={() => setDialog('books')}>
                <Plus aria-hidden size={16} />
                Add books
              </button>
            </span>
          ) : (
            <span className="flex gap-2">
              <Link to="/import" className={quiet}>
                Import
              </Link>
              <Link to="/search" className={primary}>
                <Plus aria-hidden size={16} />
                Add a book
              </Link>
            </span>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="search" aria-label="Search the library">
          <input
            type="search"
            aria-label="Find in library"
            placeholder={
              category ? `Find in ${category.name}` : 'Find by title, name, notes or quote'
            }
            value={params.get('q') ?? ''}
            onChange={(e) => set('q', e.target.value)}
            className={`${fieldClass} min-w-0 flex-1 basis-56 touch:basis-40`}
          />
          <select
            aria-label="Filter by copy"
            value={filter.copy ?? ''}
            onChange={(e) => set('copy', e.target.value)}
            className={fieldClass}
          >
            <option value="">With or without a copy</option>
            {COPY_FILTERS.filter((c) => COPY_MENU.includes(c) || c === filter.copy).map((c) => (
              <option key={c} value={c}>
                {COPY_LABEL[c]}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort by"
            value={filter.sort ?? 'added'}
            onChange={(e) => {
              const next = new URLSearchParams(params)
              if (e.target.value === 'added') next.delete('sort')
              else next.set('sort', e.target.value)
              // Each sort begins the usual way round.
              next.delete('dir')
              setParams(next, { replace: true })
            }}
            className={fieldClass}
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {SORT_LABEL[s]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`${quiet} ${filter.reverse ? 'border-[var(--accent)] bg-[var(--surface-2)]' : ''}`}
            aria-label="Reverse the order"
            aria-pressed={filter.reverse ?? false}
            title="Reverse the order"
            onClick={() => set('dir', filter.reverse ? undefined : 'back')}
          >
            <ArrowDownUp aria-hidden size={16} />
          </button>
          <select
            aria-label="Group by"
            value={builtIn?.id ?? grouping?.id ?? ''}
            onChange={(e) => set('group', e.target.value)}
            className={`${fieldClass} max-w-56 touch:max-lg:max-w-44`}
          >
            <option value="">Not grouped</option>
            <option value={BY_TAG}>By category</option>
            {BUILT_IN.map((g) => (
              <option key={g.id} value={g.id}>
                By {g.label}
              </option>
            ))}
            {fields
              .filter((f) => f.options.length > 0)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  By {f.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            className={quiet}
            aria-label={layout === 'list' ? 'Show covers' : 'Show a list'}
            title={layout === 'list' ? 'Show covers' : 'Show a list'}
            onClick={() => {
              const next = layout === 'list' ? 'covers' : 'list'
              setLayout(next)
              try {
                localStorage.setItem(LAYOUT_KEY, next)
              } catch {
                // Storage blocked: the choice lasts until the page is left.
              }
            }}
          >
            {layout === 'list' ? (
              <LayoutGrid aria-hidden size={16} />
            ) : (
              <List aria-hidden size={16} />
            )}
          </button>
          <button
            type="button"
            className={quiet}
            onClick={() => setChosen(chosen ? null : new Set())}
          >
            {chosen ? 'Stop selecting' : 'Select'}
          </button>
        </div>

        {chips.length > 0 && (
          <p className="mt-3 flex flex-wrap gap-2 text-sm">
            {chips.map((c) => (
              <button
                key={c.param}
                type="button"
                aria-label={`Stop filtering by ${c.label}`}
                onClick={() => set(c.param, undefined)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] py-0.5 pr-2 pl-3"
              >
                {c.label}
                <X aria-hidden size={14} />
              </button>
            ))}
          </p>
        )}

        {chosen && (
          <SelectionBar
            chosen={chosen}
            onSelectShown={() => setChosen(new Set([...chosen, ...items.map((i) => i.id)]))}
            onClear={() => setChosen(new Set())}
          />
        )}

        {items.length === 0 ? (
          <p className="mt-8 text-[var(--muted)]">
            {category && !filter.text && chips.length === 0
              ? 'No books here yet. Choose “Add books” to put some in.'
              : filter.best && chips.length === 1 && !filter.text
                ? 'No favorites yet. Click the heart beside a book to put it here.'
                : 'Nothing matches.'}
          </p>
        ) : shelves ? (
          <Shelves
            key={builtIn?.id ?? grouping?.id}
            shelves={shelves}
            rest={builtIn?.rest}
            searching={Boolean(filter.text)}
            layout={layout}
            selection={chosen ? { ids: chosen, toggle } : undefined}
          />
        ) : (
          <ItemRows
            items={items}
            layout={layout}
            selection={chosen ? { ids: chosen, toggle } : undefined}
          />
        )}
      </section>

      {dialog === 'new' && (
        <NewCategory
          onClose={() => setDialog(null)}
          onMade={(made) => {
            void navigate(categoryUrl(made))
            setDialog('books')
          }}
        />
      )}
      {dialog === 'edit' && category && (
        <EditCategory
          category={category}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null)
            void navigate(categoryUrl(saved), { replace: true })
          }}
        />
      )}
      {dialog === 'books' && category && (
        <BookPicker category={category} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}

/** What can be done to every ticked item. */
function SelectionBar({
  chosen,
  onSelectShown,
  onClear,
}: {
  chosen: ReadonlySet<string>
  onSelectShown: () => void
  onClear: () => void
}) {
  const library = useLibrary()
  const [filing, setFiling] = useState(false)
  const [said, setSaid] = useState('')
  const none = chosen.size === 0

  const apply = async (patch: ItemPatch, label: string) => {
    try {
      await library.updateMany(chosen, patch)
      setSaid(`Marked ${chosen.size} as ${label}.`)
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="sticky top-[calc(4rem+var(--tabs)+var(--music,0px))] z-10 mt-3 rounded-md border border-[var(--accent)] bg-[var(--surface)] p-3 shadow-md">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={none} className={primary} onClick={() => setFiling(true)}>
          <FolderPlus aria-hidden size={16} />
          Add to categories
        </button>
        <select
          aria-label="Mark as read or unread"
          disabled={none}
          value=""
          onChange={(e) => {
            const status = e.target.value as Status
            void apply({ status }, STATUS_LABEL_ANY[status].toLowerCase())
          }}
          className={fieldClass}
        >
          <option value="">Set status…</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL_ANY[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Set ownership"
          disabled={none}
          value=""
          onChange={(e) => {
            const ownership = e.target.value as Ownership
            void apply({ ownership }, OWNERSHIP_LABEL[ownership].toLowerCase())
          }}
          className={fieldClass}
        >
          <option value="">Set ownership…</option>
          {OWNERSHIPS.map((o) => (
            <option key={o} value={o}>
              {OWNERSHIP_LABEL[o]}
            </option>
          ))}
        </select>
        <select
          aria-label="Add to favorites, or take out"
          disabled={none}
          value=""
          onChange={(e) => {
            const best = e.target.value === 'yes'
            void apply({ best }, best ? 'added to favorites' : 'taken out of favorites')
          }}
          className={fieldClass}
        >
          <option value="">Set favorite…</option>
          <option value="yes">Favorite</option>
          <option value="no">Not a favorite</option>
        </select>
      </div>
      <p className="mt-2 flex flex-wrap gap-3 text-xs text-[var(--muted)]">
        <span>{chosen.size} selected</span>
        <button type="button" className="underline" onClick={onSelectShown}>
          Select everything shown
        </button>
        <button type="button" className="underline" onClick={onClear}>
          Select none
        </button>
        <span aria-live="polite">{said}</span>
      </p>
      {filing && <CategoryPicker ids={[...chosen]} onClose={() => setFiling(false)} />}
    </div>
  )
}

/** Books under each category's heading. The ones in no category start folded away, except in a search. */
function Shelves({
  shelves,
  rest = 'In none of these',
  searching,
  layout,
  selection,
}: {
  shelves: Shelf[]
  /** What to call the books under no heading. */
  rest?: string
  searching: boolean
  layout: ItemLayout
  selection?: Selection
}) {
  return shelves.map(({ name, items }) => (
    <details
      key={name ?? ''}
      open={name !== null || searching || shelves.length === 1}
      className="mt-6"
    >
      <summary className="cursor-pointer border-b border-[var(--border)] pb-1.5 text-lg font-semibold">
        {name ?? rest}{' '}
        <span className="text-sm font-normal text-[var(--muted)]">{items.length}</span>
      </summary>
      {items.length > 0 ? (
        <ItemRows items={items} layout={layout} selection={selection} />
      ) : (
        <p className="py-2 text-sm text-[var(--muted)]">No books here yet.</p>
      )}
    </details>
  ))
}
