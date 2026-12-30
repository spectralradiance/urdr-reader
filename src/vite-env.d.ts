/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LIBRARY_URL?: string
  /** The app key Dropbox gave this build. Not secret. */
  readonly VITE_DROPBOX_KEY?: string
}
