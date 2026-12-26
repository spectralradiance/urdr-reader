import '@fontsource-variable/inter'
import '@fontsource-variable/literata'
import '@fontsource-variable/literata/wght-italic.css'
import '@fontsource-variable/eb-garamond'
import '@fontsource-variable/eb-garamond/wght-italic.css'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/400-italic.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import './index.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import initSqlJs from 'sql.js'
import sqlWasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { Library } from './fylgja/library/library.ts'
import { LibraryProvider } from './fylgja/library/LibraryContext.tsx'
import { ReaderBridge } from './fylgja/readerBridge.ts'
import { MemoryFileStore, OpfsFileStore, type FileStore } from './fylgja/storage/fileStore.ts'
import { FolderFileStore, inDesktopApp } from './fylgja/storage/folderFileStore.ts'
import { SyncProvider } from './fylgja/sync/SyncContext.tsx'
import { SyncController } from './fylgja/sync/syncController.ts'
import { router } from './router.tsx'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      // Books on the device load through queries too, so they mustn't wait for a connection.
      networkMode: 'always',
    },
  },
})

async function openFiles(): Promise<{ fs: FileStore; persistent: boolean }> {
  if (inDesktopApp())
    return { fs: await FolderFileStore.open(() => OpfsFileStore.open()), persistent: true }
  try {
    const fs = await OpfsFileStore.open()
    // Ask the browser not to clear the library under storage pressure. Not every browser
    // grants it; the files stay either way unless the user clears site data.
    void navigator.storage.persist?.()
    return { fs, persistent: true }
  } catch (e) {
    console.warn('No private file storage; the library will only last for this tab.', e)
    return { fs: new MemoryFileStore(), persistent: false }
  }
}

async function start() {
  const root = createRoot(document.getElementById('root')!)
  try {
    const [{ fs, persistent }, SQL] = await Promise.all([
      openFiles(),
      initSqlJs({ locateFile: () => sqlWasmUrl }),
    ])
    const library = await Library.open(fs, SQL)
    const sync = new SyncController(library)
    root.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <LibraryProvider library={library} persistent={persistent}>
            <SyncProvider controller={sync}>
              <RouterProvider router={router} />
            </SyncProvider>
          </LibraryProvider>
        </QueryClientProvider>
      </StrictMode>,
    )
    // The first sync comes before the bridge, so a new device meets the books already in the
    // repository instead of making its own copies of them.
    await Promise.race([sync.start(), new Promise((done) => setTimeout(done, 20_000))])
    new ReaderBridge(library).start()
  } catch (e) {
    console.error(e)
    root.render(
      <p role="alert" style={{ padding: 16 }}>
        Urdr couldn't open your library: {e instanceof Error ? e.message : String(e)}
      </p>,
    )
  }
}

void start()

// Lets the site open offline and be installed (pwa/sw.js). The desktop app has its files already.
if (import.meta.env.PROD && !inDesktopApp() && 'serviceWorker' in navigator)
  navigator.serviceWorker
    .register('/sw.js')
    .catch((e: unknown) => console.warn('Urdr won’t open offline.', e))
