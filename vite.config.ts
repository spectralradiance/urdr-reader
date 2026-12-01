import { lookup } from 'node:dns/promises'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { kokoroAssets } from '@norn-apps/speech-kokoro/vite'
import { defineConfig, type Plugin } from 'vite'
import { checkHostName, isPrivateIp, relayFeed } from './worker/feed.ts'
import { relaySubstackProfile } from './worker/substackProfile.ts'

async function checkHost(url: URL) {
  checkHostName(url)
  const addrs = await lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true })
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address)))
    throw new Error('That address is not publicly reachable')
}

/**
 * Dev stand-in for the Worker's /proxy/feed route (same code). This one runs on your own
 * machine, so it also resolves each host and refuses private addresses (SSRF).
 */
function feedRelay(): Plugin {
  return {
    name: 'urdr-feed-relay',
    configureServer(server) {
      server.middlewares.use('/proxy/feed', (req, res, next) => {
        const respond = async () => {
          const params = new URL(req.url ?? '', 'http://localhost').searchParams
          const header = (name: string) => {
            const v = req.headers[name]
            return typeof v === 'string' ? v : null
          }
          const out = await relayFeed(
            {
              url: params.get('url'),
              discover: params.get('discover') === '1',
              etag: header('x-etag'),
              lastModified: header('x-last-modified'),
            },
            checkHost,
          )
          res.statusCode = out.status
          out.headers.forEach((value, key) => res.setHeader(key, value))
          res.end(await out.text())
        }
        // Connect ignores returned promises: pass failures on, or the request hangs.
        respond().catch(next)
      })
      server.middlewares.use('/proxy/substack-profile', (req, res, next) => {
        const respond = async () => {
          const params = new URL(req.url ?? '', 'http://localhost').searchParams
          const out = await relaySubstackProfile(params.get('handle'))
          res.statusCode = out.status
          out.headers.forEach((value, key) => res.setHeader(key, value))
          res.end(await out.text())
        }
        respond().catch(next)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // kokoroAssets serves ONNX Runtime's files for the Kokoro voices from the app, not a CDN.
  plugins: [react(), tailwindcss(), feedRelay(), kokoroAssets()],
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
