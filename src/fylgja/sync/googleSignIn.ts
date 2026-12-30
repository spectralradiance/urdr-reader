import type { OAuthClient } from '@norn-apps/git-sync'

/** Google Drive's sign-in, which the desktop app does for the page (desktop/googleSignIn.ts). */
const ask = (method: string) => fetch('/google-sign-in', { method, headers: { 'x-urdr': '1' } })

/** Whether this build is registered with Google. */
export async function googleReady(): Promise<boolean> {
  const response = await ask('GET').catch(() => null)
  return Boolean(response?.ok && ((await response.json()) as { ready: boolean }).ready)
}

/** Opens Google's page in the user's browser and waits for them to finish there. */
export async function googleSignIn(): Promise<{ client: OAuthClient; token: string }> {
  const response = await ask('POST')
  if (!response.ok) throw new Error(await response.text())
  return (await response.json()) as { client: OAuthClient; token: string }
}
