import { join } from 'node:path'
import type { Folders } from './folders.ts'
import { Music } from './music.ts'
import { pause, Place } from './place.ts'
import { sharingOf } from './sharing.ts'

/** How long Urdr gets to take the place it asked for, before it's taken to have gone again. */
const PATIENCE = 5000

/**
 * Shares with the user's other devices whenever Urdr isn't open. They leave what they send in the
 * exchange, and Urdr puts it in the library when it's next opened, so no record is changed here.
 * `end` stops it, and resolves once anything being saved has been.
 */
export function shareWhileClosed(folders: Folders, root: string, retryMs = 3000) {
  const place = new Place(folders.userData)
  let over = false
  let interrupt = () => {}

  const turn = async () => {
    const asked = new Promise<void>((done) => (interrupt = place.asked = done))
    if (over) return
    // Made anew each time, as Urdr has changed what they keep in memory.
    const music = new Music({
      indexFile: join(folders.userData, 'music-index.json'),
      defaultFolder: folders.music,
      libraryFolder: folders.library,
      chooseFolder: async () => undefined,
    })
    const { devices, share } = sharingOf(folders, root, music)
    let leaving = false
    void asked.then(() => (leaving = true))
    const wanted = await devices.sharesWhenClosed().catch((e: unknown) => {
      console.error('What’s shared couldn’t be read', e)
      return false
    })
    let said: string | undefined
    while (wanted && !leaving) {
      await share.start()
      if (share.on) break
      // Urdr may not quite have gone, or another program has the port for now.
      if (share.error !== said) console.error((said = share.error))
      await Promise.race([asked, pause(retryMs)])
    }
    await asked
    await share.stop()
  }

  const running = (async () => {
    await place.hold('wait')
    for (;;) {
      await turn()
      await place.leave()
      if (over) return
      await place.hold('wait', PATIENCE)
    }
  })()
  return {
    running,
    end: async () => {
      over = true
      interrupt()
      // While Urdr is open there's nothing to finish.
      if (place.held) await running
    },
  }
}
