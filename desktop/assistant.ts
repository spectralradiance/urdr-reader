import { serveTools } from '@norn-apps/ai-core/node'
import app from '../package.json' with { type: 'json' }
import { urdrTools } from './assistantTools.ts'
import { foldersOf, type SystemFolders } from './folders.ts'

/**
 * Lets an assistant on this computer look things up in the library, whether Urdr is open or not.
 * Gjallarhorn (norns-kit/installer) starts it with the system's folders as its argument, asks over
 * its input and output, and ends it. It only reads.
 */
await serveTools({
  app: 'urdr',
  version: app.version,
  instructions:
    'The user’s books, albums and films, with their notes, reviews, quotes, reading lists, and the essays and poems they’ve saved.',
  tools: urdrTools(foldersOf(JSON.parse(process.argv[2]!) as SystemFolders)),
})
