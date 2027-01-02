import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { build, createServer } from 'vite'
import electron from 'electron'

/**
 * `node desktop/run.ts` opens the app on what `vite build` last made; with --dev, it opens it on
 * a Vite server, so edits show at once. With --build it only compiles the desktop part.
 */
const root = join(import.meta.dirname, '..')
const has = (flag: string) => process.argv.includes(flag)

// The app, what goes on while it's closed, and what an assistant elsewhere looks things up with.
for (const name of ['main', 'background', 'assistant'])
  await build({
    configFile: false,
    root,
    publicDir: false,
    logLevel: 'warn',
    // Everything goes in the one file, so the app doesn't need node_modules beside it.
    ssr: { noExternal: true },
    build: {
      ssr: `desktop/${name}.ts`,
      outDir: 'dist-desktop',
      emptyOutDir: name === 'main',
      target: 'node24',
      rolldownOptions: {
        external: ['electron'],
        output: { entryFileNames: `${name}.js` },
      },
    },
  })

if (!has('--build')) {
  // A fixed port: the trial library is stored under this address.
  const server = has('--dev')
    ? await createServer({ root, server: { port: 5273, strictPort: true, host: 'localhost' } })
    : undefined
  await server?.listen()
  // In Node, the package is the path of the program, though its types describe the program's API.
  const child = spawn(electron as unknown as string, [root], {
    stdio: 'inherit',
    env: { ...process.env, URDR_DEV_URL: server?.resolvedUrls?.local[0] ?? '' },
  })
  child.on('exit', (code) => {
    void server?.close()
    process.exitCode = code ?? 0
  })
}
