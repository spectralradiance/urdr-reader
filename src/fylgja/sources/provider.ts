import type { ExternalIds, MediaType, Role } from '../model/types.ts'

/**
 * One adapter per public source (docs/PLAN.md, "Search layer"). Each maps its source's format
 * into these shapes, so adding a media type means writing one more adapter.
 */
export interface SearchResult {
  /** The source's own ID for this result, passed back to getDetails. */
  sourceId: string
  type: MediaType
  title: string
  year?: number
  coverUrl?: string
  /** Display line such as the author or artist. */
  byline?: string
}

export interface ResultDetails extends SearchResult {
  externalIds: ExternalIds
  credits: { name: string; role: Role; externalIds: ExternalIds }[]
  /** Subjects, genres or tags from the source, used for recommendations. */
  subjects: string[]
}

export interface Provider {
  /** Stable key, such as 'open-library'. */
  id: string
  /** The source's name, for messages. */
  name: string
  /** Credit line shown wherever this source's data appears. */
  attribution: string
  homepage: string
  type: MediaType
  /** The IDs a saved copy of this result would carry, to tell whether it's already saved. */
  idsFor(sourceId: string): ExternalIds
  search(query: string, signal?: AbortSignal): Promise<SearchResult[]>
  getDetails(sourceId: string, signal?: AbortSignal): Promise<ResultDetails>
}

/** Thrown when a source needs a key the user hasn't given yet. */
export class MissingKeyError extends Error {}
