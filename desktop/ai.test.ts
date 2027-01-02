import type { askModel } from '@norn-apps/ai-core/models'
import { expect, it, vi } from 'vitest'
import { serveAi } from './ai.ts'

const post = (path: string, body: object, headers: Record<string, string> = { 'x-urdr': '1' }) =>
  new Request(`urdr://app${path}`, { method: 'POST', body: JSON.stringify(body), headers })
const answering = (text: string) =>
  vi.fn<typeof askModel>(async () => ({
    message: { role: 'assistant', text },
    stop: 'end',
    usage: {},
  }))
const asked = {
  things: [{ name: 'Water', description: 'Rivers' }],
  works: [{ title: 'A River' }],
  one: false,
}

it('asks a model on this computer, and only that', async () => {
  const history = { add: vi.fn(async () => {}) }
  const ask = answering('1: 1')
  const match = (model: string) => serveAi(post('/ai/match', { ...asked, model }), history, ask)
  expect(await (await match('qwen3:14b'))!.json()).toEqual([[0]])
  expect(ask.mock.calls[0][0].choice).toMatchObject({ provider: 'ollama', model: 'qwen3:14b' })
  expect((await match('glm-4.6:cloud'))!.status).toBe(500)
  expect(ask).toHaveBeenCalledTimes(1)
})

it('answers only the page, and keeps what was done', async () => {
  const history = { add: vi.fn(async () => {}) }
  expect((await serveAi(post('/ai/match', asked, {}), history))!.status).toBe(403)
  expect(await serveAi(post('/files', {}), history)).toBeNull()
  await serveAi(post('/ai/kept', { did: 'sort', summary: 'Put 1 book…', model: 'm' }), history)
  expect(history.add).toHaveBeenCalledWith(
    expect.objectContaining({ app: 'urdr', by: 'm', did: 'sort' }),
  )
})
