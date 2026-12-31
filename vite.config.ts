import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { kokoroAssets } from '@norn-apps/speech-kokoro/vite'
import { defineConfig, type Plugin } from 'vite'
import { localRelay } from './desktop/relay.ts'
import { pdfAssets } from './pwa/pdfAssets.ts'
import { offline } from './pwa/plugin.ts'

/** Dev stand-in for the Worker's feed routes, which the desktop app also runs (desktop/relay.ts). */
function feedRelay(): Plugin {
  return {
    name: 'urdr-feed-relay',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const respond = async () => {
          const headers = Object.entries(req.headers).flatMap(([name, v]) =>
            name.startsWith('x-') && typeof v === 'string' ? [[name, v] as [string, string]] : [],
          )
          const url = new URL(req.url ?? '/', 'http://localhost')
          const out = await localRelay(new Request(url, { method: req.method, headers }))
          if (!out) return next()
          res.statusCode = out.status
          out.headers.forEach((value, key) => res.setHeader(key, value))
          res.end(await out.text())
        }
        // Connect ignores returned promises: pass failures on, or the request hangs.
        if (req.url?.startsWith('/proxy/')) respond().catch(next)
        else next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // kokoroAssets serves ONNX Runtime's files for the Kokoro voices from the app, not a CDN.
  plugins: [react(), tailwindcss(), feedRelay(), kokoroAssets(), pdfAssets(), offline()],
  // The Kokoro worker's runtime loads part of itself on demand, which needs module workers.
  worker: { format: 'es' },
  server: {
    proxy: {
      // Dev stand-in for the Cloudflare Worker proxy (worker/index.ts).
      '/proxy/gutendex': {
        target: 'https://gutendex.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy\/gutendex/, ''),
      },
    },
  },
})
