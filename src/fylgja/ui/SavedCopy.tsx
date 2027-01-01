import { Link, useLocation } from 'react-router'
import { kindOfCopy, savedCopyId } from '../../books/saved.ts'
import { useRecordedCopies } from '../../features/listen/recorded.ts'
import { leftFor } from '../../features/reader/bookHome.ts'
import { hasComputer } from '../storage/computer.ts'
import { inDesktopApp, openResource } from '../storage/folderFileStore.ts'

/** Another program for a copy can only be opened on the computer itself. */
export const canOpenCopy = (file: string) =>
  inDesktopApp() || (hasComputer() && kindOfCopy(file) !== undefined)

/** Opens the copy of a resource in the reader, or in the user's program for it if it's another kind. */
export function SavedCopy({
  file,
  className,
  onError,
}: {
  file: string | undefined
  className: string
  /** Null when it opened. */
  onError: (message: string | null) => void
}) {
  const { pathname, search } = useLocation()
  const recorded = useRecordedCopies()
  if (!file || !canOpenCopy(file)) return null
  if (kindOfCopy(file)) {
    const id = savedCopyId(file)
    return (
      <Link
        to={`/read/${id}`}
        title={recorded.has(file) ? 'With a recording to listen to' : undefined}
        className={className}
        onClickCapture={() => leftFor(id, pathname + search)}
      >
        Read
      </Link>
    )
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        void openResource(file).then(
          () => onError(null),
          (e: unknown) => onError(e instanceof Error ? e.message : String(e)),
        )
      }
    >
      Read
    </button>
  )
}
