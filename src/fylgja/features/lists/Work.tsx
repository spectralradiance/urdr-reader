import { useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import type { Item, Reading } from '../../model/types.ts'
import { inDesktopApp } from '../../storage/folderFileStore.ts'
import { ReadButton } from '../../ui/ReadButton.tsx'
import { SavedCopy } from '../../ui/SavedCopy.tsx'
import { OPEN } from '../../ui/controls.tsx'
import { webAddress } from './lists.ts'

export const quiet = 'underline text-[var(--muted)] hover:text-[var(--fg)]'
/** Longer than this is cut short until it's asked for. */
const LONG = 220
const KIND = { book: 'Book', album: 'Album', movie: 'Film' }

/**
 * One thing to read, in a list or below one, with one way to open it whatever it is. Its title goes
 * to its own page in the app.
 */
export function Work({
  title,
  by,
  item,
  reading,
  about = reading?.about ?? item?.notes,
  muted = false,
  lead,
  actions,
  end,
  onError,
}: {
  title: string
  by?: string
  item?: Item
  reading?: Reading
  about?: string
  muted?: boolean
  /** Before the title, such as a box to tick. */
  lead?: ReactNode
  /** Under the words. */
  actions?: ReactNode
  /** In place of what opens it. */
  end?: ReactNode
  onError: (message: string | null) => void
}) {
  const { pathname, search } = useLocation()
  const [whole, setWhole] = useState(false)
  const long = Boolean(about && about.length > LONG)
  const file = inDesktopApp() ? reading?.file : undefined
  const web = webAddress(reading?.link ?? item?.link)
  const page = item ? `/item/${item.id}` : reading && `/reading/${reading.id}`
  const kind = reading?.kind ?? (item && KIND[item.type])
  return (
    <li className="flex items-start gap-3 py-2.5 text-sm">
      {lead}
      <div className="min-w-0 flex-1">
        <span className={muted ? 'text-[var(--muted)]' : ''}>
          {page ? (
            <Link
              to={page}
              state={{ from: pathname + search }}
              className="text-left font-medium underline"
            >
              {title}
            </Link>
          ) : (
            <span className="font-medium">{title}</span>
          )}
          {by && <span className="text-[var(--muted)]">, {by}</span>}
        </span>
        {kind && <span className="ml-2 text-xs text-[var(--muted)]">{kind}</span>}
        {about && (
          <p className={`mt-0.5 whitespace-pre-wrap ${long && !whole ? 'line-clamp-3' : ''}`}>
            {about}
          </p>
        )}
        {(actions || long) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {long && (
              <button
                type="button"
                aria-expanded={whole}
                className={quiet}
                onClick={() => setWhole(!whole)}
              >
                {whole ? 'Less' : 'More'}
              </button>
            )}
            {actions}
          </div>
        )}
      </div>
      {end ??
        (item?.externalIds.urdr ? (
          <ReadButton readerId={item.externalIds.urdr} begun={false} plain />
        ) : file ? (
          <SavedCopy file={file} className={OPEN} onError={onError} />
        ) : (
          web && (
            <a href={web} target="_blank" rel="noreferrer" className={OPEN}>
              Online
            </a>
          )
        ))}
    </li>
  )
}
