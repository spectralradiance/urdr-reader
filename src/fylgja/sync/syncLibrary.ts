import { sync, type SyncOptions, type SyncResult } from '@norn-apps/git-sync'
import type { Library } from '../library/library.ts'
import { isLibraryFile, mergeLibraryFile, type SyncConflict } from './mergeRecords.ts'

type Change = { path: string; content: string | null }

/** A file the sync was about to write was edited after the sync read it. */
class EditedMeanwhile extends Error {}

/** Times to start again after such an edit, before holding edits back to get it done. */
const RETRIES = 2

/**
 * Syncs the library's files. Edits are held back only while its files are read and written, not
 * while the network is waited for, so closing the app during a slow sync loses nothing. An edit
 * made meanwhile is either left for the next sync or, if it is to a file this one would write,
 * merged by starting again.
 */
export async function syncLibrary(
  library: Library,
  options: Omit<SyncOptions<SyncConflict>, 'local' | 'include' | 'merge'>,
  /** Writes what came in. */
  apply: (changes: Change[]) => Promise<void> = (changes) => library.applyFiles(changes),
): Promise<SyncResult<SyncConflict>> {
  const run = (local: SyncOptions<SyncConflict>['local']) =>
    sync<SyncConflict>({ ...options, include: isLibraryFile, merge: mergeLibraryFile, local })

  for (let i = 0; i <= RETRIES; i++) {
    let read = new Map<string, string>()
    try {
      return await run({
        read: () => library.exclusive(async () => (read = await library.readFiles())),
        apply: (changes) =>
          library.exclusive(async () => {
            if (
              !(await library.isUnchanged(
                read,
                changes.map((c) => c.path),
              ))
            )
              throw new EditedMeanwhile()
            await apply(changes)
          }),
      })
    } catch (e) {
      if (!(e instanceof EditedMeanwhile)) throw e
    }
  }
  return library.exclusive(() => run({ read: () => library.readFiles(), apply }))
}
