import { type HistoryEntry, ModelError } from '@norn-apps/ai-core'
import { askModel, findModels } from '@norn-apps/ai-core/models'
import type { History } from '@norn-apps/ai-core/node'
import { describePrompt, matchPrompt, readDescriptions, readMatches } from '../src/ai/match.ts'
import {
  headingsPrompt,
  markPrompt,
  pickPrompt,
  readHeadings,
  readMarks,
  readPicks,
  readSubjects,
  readWhys,
  subjectsPrompt,
  whyPrompt,
} from '../src/ai/suggest.ts'

interface Task {
  prompt: (asked: never) => { system: string; text: string }
  read: (answer: string, asked: never) => unknown
}
const TASKS: Record<string, Task | undefined> = {
  '/ai/match': { prompt: matchPrompt, read: readMatches },
  '/ai/describe': { prompt: describePrompt, read: readDescriptions },
  '/ai/pick': { prompt: pickPrompt, read: readPicks },
  '/ai/mark': { prompt: markPrompt, read: readMarks },
  '/ai/why': { prompt: whyPrompt, read: readWhys },
  '/ai/headings': { prompt: headingsPrompt, read: readHeadings },
  '/ai/subjects': { prompt: subjectsPrompt, read: readSubjects },
}

/** Held from the first question, so that the model isn't loaded again for a longer one. */
const CONTEXT = 8192

/**
 * What the page asks of a model, which is one on this computer: what's in the library goes nowhere.
 *
 * - GET /ai/models lists them.
 * - POST to one of TASKS has a model do that.
 * - POST /ai/kept puts what came of it in the history the Norn apps share.
 *
 * Returns null for any other path.
 */
export async function serveAi(
  request: Request,
  history: Pick<History, 'add'>,
  ask: typeof askModel = askModel,
): Promise<Response | null> {
  const { pathname } = new URL(request.url)
  if (!pathname.startsWith('/ai/')) return null
  // A page from elsewhere can't send this header without being allowed to first.
  if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
  const say = async (model: string, { system, text }: { system: string; text: string }) => {
    // Ollama runs these on servers of its own.
    if (!model || /[:-]cloud$/.test(model)) throw new Error('That model isn’t on this computer.')
    const { message } = await ask({
      choice: { id: model, provider: 'ollama', model, name: model, contextAtLeast: CONTEXT },
      system,
      tools: [],
      messages: [{ role: 'user', text }],
      once: true,
      onText: () => {},
      signal: request.signal,
    })
    return message.text
  }
  try {
    if (request.method === 'GET' && pathname === '/ai/models') {
      const found = await findModels({ provider: 'ollama' })
      return Response.json(found.map((m) => m.model).filter((m) => !/[:-]cloud$/.test(m)))
    }
    if (request.method !== 'POST') return new Response('Not found', { status: 404 })
    const task = TASKS[pathname]
    if (task) {
      const { model, ...asked } = (await request.json()) as { model: string }
      return Response.json(task.read(await say(model, task.prompt(asked as never)), asked as never))
    }
    if (pathname === '/ai/kept') {
      const { model, did, summary, changes } = (await request.json()) as HistoryEntry
      await history.add({
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        app: 'urdr',
        by: model ?? 'you',
        did,
        summary,
        changes,
        model,
      })
      return new Response(null, { status: 204 })
    }
    return new Response('Not found', { status: 404 })
  } catch (e) {
    if (!(e instanceof ModelError)) console.error(pathname, e)
    return new Response(e instanceof Error ? e.message : String(e), { status: 500 })
  }
}
