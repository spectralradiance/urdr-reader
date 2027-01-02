import { join } from 'node:path'

/** Where the system keeps each kind of thing for this user, as Electron gives it. */
export interface SystemFolders {
  appData: string
  documents: string
  music: string
}

/** Where Urdr keeps its own, for the app and for what it does in the background alike. */
export function foldersOf(system: SystemFolders, name = 'Urdr') {
  // Lets a test run on a library of its own.
  const own = process.env.URDR_USER_DATA
  const userData = own ?? join(system.appData, name)
  /** The user's own folder, not app data, so they can find it, copy it and back it up. */
  const library = own ? join(own, 'Library') : join(system.documents, 'Urdr')
  return {
    userData,
    library,
    /** Every ebook, copied here whatever folder it was added from. */
    books: join(library, 'books'),
    /** Copies of articles and papers the user saved to write from. */
    resources: join(library, 'resources'),
    /** What assistants did, in every Norn app. */
    aiHistory: own ? join(own, 'AI history') : join(system.documents, 'Norns', 'AI history'),
    music: process.env.URDR_MUSIC ?? system.music,
  }
}

export type Folders = ReturnType<typeof foldersOf>
