import { join } from 'node:path'
import { Devices } from './devices.ts'
import { Exchange } from './exchange.ts'
import type { Folders } from './folders.ts'
import type { Music } from './music.ts'
import { localRelay } from './relay.ts'
import { openResource } from './resources.ts'
import { PORT, Share } from './share.ts'

/** Syncing with the user's other devices, which is off until they turn it on. */
export function sharingOf(folders: Folders, root: string, music: Music) {
  const port = Number(process.env.URDR_SHARE_PORT) || PORT
  const devices = new Devices(join(folders.userData, 'devices.json'))
  const exchange = new Exchange({
    folder: join(folders.userData, 'exchange'),
    booksFolder: folders.books,
  })
  const share = new Share({
    devices,
    root,
    port,
    exchange: (request) => exchange.serve(request),
    music: (request) => music.serve(request),
    resources: (request) =>
      openResource(folders.resources, request, async () => 'Only on the computer itself'),
    relay: localRelay,
  })
  return { devices, exchange, share, port }
}
