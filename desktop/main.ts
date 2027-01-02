import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { modelFiles, sharedModels, speechModels } from '@norn-apps/speech-listen/models'
import { app, BrowserWindow, dialog, Menu, protocol, screen, session, shell } from 'electron'
import { serveBooks } from './books.ts'
import { Devices } from './devices.ts'
import { Exchange } from './exchange.ts'
import { serveFile } from './files.ts'
import { serveGoogleSignIn } from './googleSignIn.ts'
import { serveLibrary } from './library.ts'
import { Music } from './music.ts'
import { checkHost, localRelay } from './relay.ts'
import { openResource } from './resources.ts'
import { PORT, serveSharing, Share } from './share.ts'
import { MODEL, Speech } from './speech.ts'

/**
 * The desktop app: the same web app in a window of its own. The window has no more reach into
 * the computer than a browser tab has. It has no preload script; anything it needs from here,
 * it asks for over HTTP-like requests to urdr://app. That includes the library, which is a folder
 * of ordinary files.
 */

// Settings, feeds and the user's own EPUBs are stored under this address, so changing it would
// leave them behind.
const ORIGIN = 'urdr://app'
/** Set by `npm run desktop:dev`: the Vite server to show instead of the built app. */
const devUrl = (!app.isPackaged && process.env.URDR_DEV_URL) || undefined
const start = devUrl ?? `${ORIGIN}/`

// Compiled to dist-desktop/, beside the web app in dist/.
const root = join(import.meta.dirname, '..', 'dist')

app.setName('Urdr')
app.setPath(
  'userData',
  // Lets a test run on a library of its own.
  process.env.URDR_USER_DATA ?? join(app.getPath('appData'), devUrl ? 'Urdr Dev' : 'Urdr'),
)
/** The user's own folder, not app data, so they can find it, copy it and back it up. */
const libraryFolder = process.env.URDR_USER_DATA
  ? join(process.env.URDR_USER_DATA, 'Library')
  : join(app.getPath('documents'), 'Urdr')
/** Every ebook, copied here whatever folder it was added from. */
const booksFolder = join(libraryFolder, 'books')
/** Copies of articles and papers the user saved to write from. */
const resourcesFolder = join(libraryFolder, 'resources')
const boundsFile = join(app.getPath('userData'), 'window.json')

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'urdr',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
])

let window: BrowserWindow | undefined

const music = new Music({
  indexFile: join(app.getPath('userData'), 'music-index.json'),
  defaultFolder: process.env.URDR_MUSIC ?? app.getPath('music'),
  libraryFolder,
  chooseFolder: async () => {
    if (!window) return
    const chosen = await dialog.showOpenDialog(window, {
      title: 'Choose your music folder',
      properties: ['openDirectory'],
    })
    return chosen.filePaths[0]
  },
})

const speech = new Speech({
  folder: join(app.getPath('userData'), 'episodes'),
  modelFolder: process.env.URDR_SPEECH_MODEL ?? join(sharedModels(), MODEL),
  script: join(import.meta.dirname, '..', 'desktop', 'transcribe.py'),
  resourcesFolder,
  checkHost,
})
app.on('will-quit', () => speech.close())
/** The voices' model, in the folder the Norn apps on this computer share. */
const models = modelFiles(speechModels())

/** Syncing with the user's other devices, which is off until they turn it on. */
const sharePort = Number(process.env.URDR_SHARE_PORT) || PORT
const devices = new Devices(join(app.getPath('userData'), 'devices.json'))
const exchange = new Exchange({ folder: join(app.getPath('userData'), 'exchange'), booksFolder })
const share = new Share({
  devices,
  root,
  port: sharePort,
  exchange: (request) => exchange.serve(request),
  music: (request) => music.serve(request),
  resources: (request) =>
    openResource(resourcesFolder, request, async () => 'Only on the computer itself'),
  relay: localRelay,
})
app.on('will-quit', () => share.stop())

// Two copies can't share one library.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('activate', () => {
    if (app.isReady() && !window) open()
  })
  void app.whenReady().then(() => {
    protocol.handle('urdr', async (request) => {
      const { host, pathname, searchParams } = new URL(request.url)
      if (host !== 'app') return new Response('Not found', { status: 404 })
      if (/^\/show-(library|books)$/.test(pathname) && request.method === 'POST') {
        if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
        const folder = pathname === '/show-books' ? booksFolder : libraryFolder
        const problem = await shell.openPath(folder)
        return new Response(problem || null, { status: problem ? 500 : 204 })
      }
      if (pathname === '/window-buttons' && request.method === 'POST') {
        if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
        const height = Number(searchParams.get('height'))
        if (!(height >= 16 && height <= 128)) return new Response('Bad request', { status: 400 })
        buttonsHeight = height
        drawButtons()
        return new Response(null, { status: 204 })
      }
      if (pathname.startsWith('/speech-models/') && request.method === 'GET')
        // One that isn't there yet is downloaded as it's handed over, so the page shows how far it is.
        return models.respond(pathname.slice('/speech-models/'.length), { fetching: true })
      return (
        (await serveLibrary(libraryFolder, request)) ??
        (await serveBooks(booksFolder, request, (path) => shell.trashItem(path))) ??
        (await openResource(resourcesFolder, request, (path) => shell.openPath(path))) ??
        (await serveGoogleSignIn(request, (url) => shell.openExternal(url))) ??
        (await music.serve(request)) ??
        (await exchange.serve(request)) ??
        (await serveSharing(request, share, devices, sharePort)) ??
        (await speech.serve(request)) ??
        (await localRelay(request)) ??
        serveFile(root, pathname)
      )
    })
    allowOnly(['clipboard-sanitized-write', 'fullscreen', 'persistent-storage'])
    if (process.platform !== 'darwin') Menu.setApplicationMenu(menu())
    open()
    devices.isOn().then(
      (on) => (on ? share.start() : undefined),
      (e: unknown) => console.error('Sharing with other devices couldn’t start', e),
    )
  })
} else app.quit()

/** Everything else a page can ask for (camera, location, notifications…) is refused. */
function allowOnly(permissions: string[]) {
  session.defaultSession.setPermissionRequestHandler((_, permission, done) =>
    done(permissions.includes(permission)),
  )
  session.defaultSession.setPermissionCheckHandler((_, permission) =>
    permissions.includes(permission),
  )
}

/** How tall the page's bar is, which the window's buttons sit in, before any zooming. */
let buttonsHeight = 56
/** The page's own colour, which says whether the buttons are drawn in black or in white. */
let pageColor = '#17181b'

const buttons = () => ({
  // See-through, so they're always on whatever the page has there.
  color: '#00000000',
  symbolColor: isLight(pageColor) ? '#1d1b18' : '#e6e2da',
  height: Math.round(buttonsHeight * (window?.webContents.getZoomFactor() ?? 1)),
})

/** Macs have their own buttons, which stay as they are. */
function drawButtons() {
  if (process.platform !== 'darwin') window?.setTitleBarOverlay(buttons())
}

/** Of a colour as #rrggbb. */
function isLight(color: string) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  return r * 0.299 + g * 0.587 + b * 0.114 > 128
}

/** The size the window was last asked to be. */
let asked = { width: 1200, height: 860 }

function open() {
  const bounds = { ...asked, ...savedBounds() }
  asked = { width: bounds.width, height: bounds.height }
  window = new BrowserWindow({
    ...bounds,
    minWidth: 360,
    minHeight: 480,
    title: 'Urdr',
    icon: join(import.meta.dirname, '..', 'desktop', 'icon.png'),
    // Shown under the page until it has drawn, so a dark theme doesn't start with a flash.
    backgroundColor: '#17181b',
    show: false,
    autoHideMenuBar: true,
    // No title bar: the app's own bar moves the window (src/ui/windowBar.ts).
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? { height: buttonsHeight } : buttons(),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  const { webContents } = window
  window.once('ready-to-show', () => window?.show())
  // The page names its background as its theme colour, and again whenever the theme changes.
  webContents.on('did-change-theme-color', (_, color) => {
    if (!color) return
    pageColor = color
    drawButtons()
  })
  window.on('close', saveBounds)
  window.on('closed', () => (window = undefined))

  // Links to the web open in the user's browser; the window only ever shows Urdr.
  webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url)
    return { action: 'deny' }
  })
  webContents.on('will-navigate', (event) => {
    if (new URL(event.url).host === new URL(start).host && event.url.startsWith(start)) return
    event.preventDefault()
    openOutside(event.url)
  })
  webContents.on('context-menu', (_, { editFlags, isEditable, selectionText }) => {
    if (!isEditable && !selectionText.trim()) return
    Menu.buildFromTemplate([
      ...(isEditable ? [{ role: 'cut' as const, enabled: editFlags.canCut }] : []),
      { role: 'copy', enabled: editFlags.canCopy },
      ...(isEditable ? [{ role: 'paste' as const, enabled: editFlags.canPaste }] : []),
      { role: 'selectAll' },
    ]).popup()
  })
  void window.loadURL(start)
}

function openOutside(url: string) {
  if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url)
}

/** Never seen, as the window has no title bar. It is there for its keys: zoom, reload, full screen. */
const menu = () =>
  Menu.buildFromTemplate([
    // Ctrl+W closes a tab, which the page does, so nothing here may take it.
    { label: 'File', submenu: [{ role: 'quit' }] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { label: 'Window', submenu: [{ role: 'minimize' }] },
  ])

/** Where the window was last time, if that's still on a screen. */
function savedBounds(): Partial<Electron.Rectangle> {
  try {
    const b = JSON.parse(readFileSync(boundsFile, 'utf8')) as Electron.Rectangle
    if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return {}
    const area = screen.getDisplayMatching(b).workArea
    const seen =
      b.x < area.x + area.width &&
      b.x + b.width > area.x &&
      b.y >= area.y - 10 &&
      b.y < area.y + area.height
    return seen ? b : { width: b.width, height: b.height }
  } catch {
    return {}
  }
}

function saveBounds() {
  if (!window) return
  const bounds = window.getNormalBounds()
  // On a scaled screen, a window without a title bar opens a few pixels larger than it was asked
  // to. Saved as it is, it would grow each time.
  const same = (side: 'width' | 'height') => Math.abs(bounds[side] - asked[side]) <= 12
  if (same('width') && same('height')) Object.assign(bounds, asked)
  try {
    writeFileSync(boundsFile, JSON.stringify(bounds))
  } catch (e) {
    console.warn('Could not remember where the window was', e)
  }
}
