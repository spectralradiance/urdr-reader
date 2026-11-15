// Filter rules, ported from Skuldr's SQL version to plain functions over Dexie rows.

import type { Article, ContentFilter, FilterField, Source } from '../db/db.ts'

export const FILTER_FIELDS: Record<FilterField, string> = {
  any: 'Anywhere',
  title: 'Title',
  text: 'Text',
  author: 'Author',
  category: 'Category',
}

export const FILTER_OPS: Record<ContentFilter['op'], string> = {
  contains: 'contains',
  not_contains: 'does not contain',
}

// Categories are joined with newlines so a match never spans two of them.
function fieldText(a: Article, field: FilterField): string {
  const cats = a.categories.join('\n')
  switch (field) {
    case 'title':
      return a.title ?? ''
    case 'text':
      return a.summary ?? ''
    case 'author':
      return a.author ?? ''
    case 'category':
      return cats
    case 'any':
      return [a.title, a.summary, a.author, cats].filter(Boolean).join('\n')
  }
}

function inScope(f: ContentFilter, source: Source | undefined): boolean {
  switch (f.scope.kind) {
    case 'all':
      return true
    case 'source':
      return source?.id === f.scope.sourceId
    case 'tag':
      return source?.tags.includes(f.scope.tag) ?? false
  }
}

/** Whether an article passes one rule. Rules don't apply outside their scope. */
export function passes(f: ContentFilter, a: Article, source: Source | undefined): boolean {
  if (!f.enabled || !f.value || !inScope(f, source)) return true
  const text = fieldText(a, f.field)
  const found = f.caseSensitive
    ? text.includes(f.value)
    : text.toLowerCase().includes(f.value.toLowerCase())
  return f.op === 'contains' ? found : !found
}

/** A predicate for articles that pass every rule. */
export function articleFilter(filters: ContentFilter[], sources: Map<string, Source>) {
  const active = filters.filter((f) => f.enabled && f.value)
  return (a: Article) => active.every((f) => passes(f, a, sources.get(a.sourceId)))
}

/** "#Books, essays ,books" → ["Books", "essays"]: trimmed, no "#", no duplicates (any case). */
export function normalizeTags(names: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of names) {
    const name = raw.trim().replace(/^#/, '').trim()
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
  }
  return out.slice(0, 20)
}

export function describeFilter(f: ContentFilter, sources: Map<string, Source>): string {
  const scope =
    f.scope.kind === 'all'
      ? ''
      : f.scope.kind === 'tag'
        ? ` (in #${f.scope.tag})`
        : ` (in ${sources.get(f.scope.sourceId)?.title ?? 'a removed source'})`
  const where =
    f.field === 'any' ? 'that mention' : `whose ${FILTER_FIELDS[f.field].toLowerCase()} has`
  return `${f.op === 'contains' ? 'Show only' : 'Hide'} articles ${where} “${f.value}”${scope}`
}
