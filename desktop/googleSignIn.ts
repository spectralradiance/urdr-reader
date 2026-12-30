import { startSignIn } from '@norn-apps/git-sync'
import { signInThroughBrowser } from '@norn-apps/git-sync/loopback'

/**
 * Signing in to Google Drive, which the page can't do itself: Google answers a desktop app at an
 * address on this computer. GET says whether this build is registered with Google; POST opens the
 * user's browser and returns the sign-in. The registration comes from .env.local (see the README)
 * and is kept out of the page's own bundle, which is also the website's.
 */
export async function serveGoogleSignIn(
  request: Request,
  open: (url: string) => Promise<unknown>,
): Promise<Response | null> {
  if (new URL(request.url).pathname !== '/google-sign-in') return null
  if (request.headers.get('x-urdr') !== '1') return new Response('Forbidden', { status: 403 })
  const id = import.meta.env?.VITE_GOOGLE_CLIENT_ID
  if (request.method === 'GET') return Response.json({ ready: Boolean(id) })
  if (request.method !== 'POST' || !id) return new Response('Not available', { status: 405 })
  try {
    const client = { id, secret: import.meta.env.VITE_GOOGLE_CLIENT_SECRET }
    const signIn = await startSignIn('googledrive', client)
    const { code, redirectUri } = await signInThroughBrowser({ url: signIn.url, open, app: 'Urdr' })
    return Response.json({ client, token: await signIn.finish(code, redirectUri) })
  } catch (e) {
    return new Response(e instanceof Error ? e.message : String(e), { status: 500 })
  }
}
