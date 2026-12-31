import { useQuery } from '@tanstack/react-query'
import { isLocalBook, localFileUrl, localImageUrls, localManifest, localText } from './local.ts'
import { isSavedCopy } from './saved.ts'
import type { BookManifest, Catalog } from './types.ts'

/** Kept on this computer, rather than with the app. */
const isHere = (id: string) => isLocalBook(id) || isSavedCopy(id)

/** Hosted library root. Served with the app in dev and prod; override to point at R2 later. */
export const LIBRARY_URL = (import.meta.env.VITE_LIBRARY_URL ?? '/library').replace(/\/$/, '')

export const bookUrl = (id: string, file = '') => `${LIBRARY_URL}/books/${id}/${file}`

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} loading ${url}`)
  return res.json() as Promise<T>
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} loading ${url}`)
  return res.text()
}

export function useCatalog() {
  return useQuery({
    queryKey: ['catalog'],
    queryFn: () => getJson<Catalog>(`${LIBRARY_URL}/catalog.json`),
    staleTime: Infinity,
  })
}

export function loadManifest(id: string): Promise<BookManifest> {
  return isHere(id) ? localManifest(id) : getJson<BookManifest>(bookUrl(id, 'manifest.json'))
}

export function useManifest(id: string | undefined) {
  return useQuery({
    queryKey: ['manifest', id],
    queryFn: () => loadManifest(id!),
    enabled: Boolean(id),
    staleTime: Infinity,
  })
}

export function fetchChapter(id: string, file: string) {
  return isHere(id) ? localText(id, file) : getText(bookUrl(id, file))
}

/**
 * Where a book's images are. Hosted books: null (paths resolve against the book folder).
 * Imported books: object URLs by file name, made once per session.
 */
export function useBookImages(id: string) {
  return useQuery({
    queryKey: ['book-images', id],
    queryFn: () => (isHere(id) ? localImageUrls(id) : null),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

/** The cover's URL: in the hosted folder, or an object URL for an imported book. */
export function useCoverSrc(id: string, cover: string | undefined) {
  const local = isHere(id)
  const query = useQuery({
    queryKey: ['cover', id, cover],
    queryFn: () => localFileUrl(id, cover!),
    enabled: local && Boolean(cover),
    staleTime: Infinity,
    gcTime: Infinity,
  })
  if (!cover) return undefined
  return local ? (query.data ?? undefined) : bookUrl(id, cover)
}

export function useChapterHtml(id: string | undefined, file: string | undefined) {
  return useQuery({
    queryKey: ['chapter', id, file],
    queryFn: () => fetchChapter(id!, file!),
    enabled: Boolean(id && file),
    staleTime: Infinity,
  })
}

export function useLicense(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['license', id],
    queryFn: () => getText(bookUrl(id, 'license.html')),
    enabled,
    staleTime: Infinity,
  })
}
