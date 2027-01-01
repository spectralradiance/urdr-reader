import { inDesktopApp } from './folderFileStore.ts'

/**
 * Urdr on a phone or tablet, opened from the user's own computer (desktop/share.ts) instead of the
 * website. It keeps its own copy of the library, and has the computer's music and saved copies.
 */
export const fromComputer = (): boolean =>
  typeof document !== 'undefined' && document.querySelector('meta[name="urdr-computer"]') !== null

const LET_IN = 'urdr.letIn'

/** Whether the computer has let this device in. The secret itself is in a cookie no page can read. */
export function isLetIn(): boolean {
  try {
    return localStorage.getItem(LET_IN) === '1'
  } catch {
    return false
  }
}

/** Forgets that it was, so the code is asked for again. */
export function forgetComputer() {
  localStorage.removeItem(LET_IN)
}

/** Gives the code the computer shows. Throws, with what to tell the user, if it isn't taken. */
export async function joinComputer(code: string, name: string) {
  const response = await fetch('/device/pair', {
    method: 'POST',
    headers: { 'x-urdr': '1' },
    body: JSON.stringify({ code, name }),
  })
  if (!response.ok) throw new Error(await response.text())
  try {
    localStorage.setItem(LET_IN, '1')
    // The user's ebooks can be many gigabytes, so here each is fetched when it's wanted.
    if (localStorage.getItem('urdr.books.ondemand') === null)
      localStorage.setItem('urdr.books.ondemand', '1')
  } catch {
    throw new Error('This browser doesn’t let Urdr store anything, so it can’t be used here.')
  }
}

/** The user's music and saved copies can be had: this is their computer, or a device of theirs. */
export const hasComputer = () => inDesktopApp() || (fromComputer() && isLetIn())
