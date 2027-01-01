import type { Source } from '../db/db.ts'

/** Podcasts have a section of their own; everything else followed is in Feeds. */
export const sectionPath = (podcast: boolean | undefined) => (podcast ? '/podcasts' : '/feeds')

export const sourcePath = (source: Pick<Source, 'id' | 'podcast'>) =>
  `${sectionPath(source.podcast)}?source=${source.id}`

export const articlePath = (id: string, source: Pick<Source, 'podcast'> | undefined) =>
  `${sectionPath(source?.podcast)}/${id}`
