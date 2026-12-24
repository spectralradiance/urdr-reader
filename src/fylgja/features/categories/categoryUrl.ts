import type { CategoryRef } from '../../library/library.ts'

/** The library showing one category. */
export const categoryUrl = ({ fieldId, name }: CategoryRef) =>
  `/library?${new URLSearchParams({ [fieldId ? `f.${fieldId}` : 'tag']: name })}`
