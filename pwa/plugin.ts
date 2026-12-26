import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

const template = fileURLToPath(new URL('./sw.js', import.meta.url))

/**
 * The built files to fetch when the app is first opened, so all of it works offline. Left for when
 * they're wanted: the voices' runtime (over 20 MB), and letters most books don't have.
 */
export function wantedOffline(names: string[]): string[] {
  return names.filter(
    (n) =>
      n !== 'index.html' &&
      !n.endsWith('.map') &&
      !/^kokoro-ort\/|ort-wasm|(^|\/)worker-/.test(n) &&
      (!n.endsWith('.woff2') || /-latin-(?!ext)/.test(n)),
  )
}

/** Writes the service worker, `sw.js`, with the list of this build's files. */
export function offline(): Plugin {
  return {
    name: 'urdr-offline',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const names = wantedOffline(Object.keys(bundle)).toSorted()
        const files = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png'].concat(
          names.map((n) => `/${n}`),
        )
        const code = readFileSync(template, 'utf8')
        const index = bundle['index.html']
        const page = index?.type === 'asset' ? String(index.source) : ''
        const version = createHash('sha256')
          .update(files.join('\n') + page + code)
          .digest('hex')
          .slice(0, 12)
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: code
            .replace('PREFIX + __VERSION__', () => `PREFIX + '${version}'`)
            .replace('__FILES__.map', () => `${JSON.stringify(files)}.map`),
        })
      },
    },
  }
}
