// Follow the publications a Substack user shows on their public profile. The relay
// (worker/substackProfile.ts) does the fetching; this side reads the handle and asks it.

import { HANDLE, type SubstackProfile } from '../../worker/substackProfile.ts'

export type { ProfilePublication, SubstackProfile } from '../../worker/substackProfile.ts'

/**
 * The handle in what the reader pasted: "@name", "name", "substack.com/@name" or any
 * substack.com/@name/... address. Returns null for anything else.
 */
export function parseProfileHandle(input: string): string | null {
  const s = input.trim()
  if (!s) return null
  const bare = s.replace(/^@/, '')
  if (!s.includes('/') && !s.includes('.') && HANDLE.test(bare)) return bare
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`)
  } catch {
    return null
  }
  if (!/^(www\.)?substack\.com$/i.test(url.hostname)) return null
  const handle = url.pathname.match(/^\/@([^/]+)/)?.[1]
  return handle && HANDLE.test(handle) ? handle : null
}

export async function fetchSubstackProfile(handle: string): Promise<SubstackProfile> {
  const res = await fetch(`/proxy/substack-profile?handle=${encodeURIComponent(handle)}`)
  if (!res.ok) throw new Error((await res.text()) || `Substack profile failed (${res.status})`)
  return (await res.json()) as SubstackProfile
}
