import { join } from 'node:path'
import { foldersOf, type SystemFolders } from './folders.ts'
import { shareWhileClosed } from './whileClosed.ts'

/**
 * What goes on while Urdr is closed. It has no window and nothing of Electron's: the program that
 * keeps the Norn apps up to date (norns-kit/installer) runs it, with the system's folders as its
 * argument, and ends it by saying `stop` or by ending itself.
 */
const folders = foldersOf(JSON.parse(process.argv[2]!) as SystemFolders)
const { running, end } = shareWhileClosed(folders, join(import.meta.dirname, '..', 'dist'))
running.catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})

let ending = false
const stop = () => {
  if (ending) return
  ending = true
  // Everything is written beside what it replaces and then swapped in, so this can't spoil a file.
  setTimeout(() => process.exit(1), 10_000)
  void end().finally(() => process.exit(0))
}
process.on('message', (said) => said === 'stop' && stop())
process.on('disconnect', stop)
