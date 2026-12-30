import { afterEach, expect, it, vi } from 'vitest'
import { serveGoogleSignIn } from './googleSignIn.ts'

afterEach(() => vi.unstubAllEnvs())

const ask = (method: string, headers: Record<string, string> = { 'x-urdr': '1' }) => {
  const open = vi.fn(async () => {})
  const request = new Request('http://app/google-sign-in', { method, headers })
  return { open, response: serveGoogleSignIn(request, open) }
}

it('answers only the app’s own page, and only when registered with Google', async () => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '')
  expect(await (await ask('GET').response)!.json()).toEqual({ ready: false })
  expect((await ask('POST').response)!.status).toBe(405)
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'id')
  expect(await (await ask('GET').response)!.json()).toEqual({ ready: true })
  const stranger = ask('POST', {})
  expect((await stranger.response)!.status).toBe(403)
  expect(stranger.open).not.toHaveBeenCalled()
  expect(await serveGoogleSignIn(new Request('http://app/other'), stranger.open)).toBeNull()
})
