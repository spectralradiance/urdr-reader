import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'

/** Scanned pages are often JBIG2 or JPEG 2000 images, which pdf.js decodes with these. */
const FILES = ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm']
/** Where `openPdf` in src/books/pdf.ts looks for them. */
const FOLDER = 'pdfjs/'

/** Serves pdf.js's image decoders from the app; without them scans come out as blank pages. */
export function pdfAssets(): Plugin {
  const folder = join(
    dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')),
    'wasm',
  )
  return {
    name: 'urdr-pdf-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = FILES.find((f) => request.url === `/${FOLDER}${f}`)
        if (!name) return next()
        response.setHeader('Content-Type', 'application/wasm')
        response.end(readFileSync(join(folder, name)))
      })
    },
    generateBundle() {
      for (const name of FILES)
        this.emitFile({
          type: 'asset',
          fileName: FOLDER + name,
          source: readFileSync(join(folder, name)),
        })
    },
  }
}
