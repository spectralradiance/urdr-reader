// Urdr doesn't open DRM-protected books, and doesn't try to remove the protection. An EPUB is
// refused when it carries a DRM scheme's licence file, or encrypts anything beyond the font
// obfuscation the EPUB spec allows (which only stops fonts being lifted out of the book).

import type JSZip from 'jszip'

/** Encryption that EPUB allows for embedded fonts; not DRM. */
const FONT_OBFUSCATION = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
])

/** Licence files left by DRM schemes: Adobe ADEPT, Apple FairPlay, Readium LCP. */
const DRM_FILES: [string, string][] = [
  ['META-INF/rights.xml', 'Adobe'],
  ['META-INF/sinf.xml', 'Apple'],
  ['META-INF/license.lcpl', 'Readium LCP'],
]

/** The DRM scheme an EPUB uses, or null when it's free to read. */
export async function detectDrm(zip: JSZip): Promise<string | null> {
  for (const [path, scheme] of DRM_FILES) if (zip.file(path)) return scheme
  const encryption = await zip.file('META-INF/encryption.xml')?.async('string')
  if (!encryption) return null
  const algorithms = [
    ...encryption.matchAll(/EncryptionMethod\b[^>]*\bAlgorithm\s*=\s*["']([^"']+)/g),
  ]
  return algorithms.some(([, a]) => !FONT_OBFUSCATION.has(a)) ? 'encryption' : null
}
