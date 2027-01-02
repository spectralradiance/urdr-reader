import type { HistoryEntry } from '@norn-apps/ai-core'
import { useSyncExternalStore } from 'react'
import { LOOSE_CATEGORIES, type Item } from '../../model/types.ts'
import type { MatchAsk, DescribeAsk, Work } from '../../../ai/match.ts'
import { inCategory, type CategoryRef, type Library } from '../../library/library.ts'

/** A small model sorts books best one at a time, and as fast: it keeps the categories in mind. */
const WORKS = 1
const DRAFTS = 12
const EXAMPLES = 8

export interface Suggestion {
  itemId: string
  category: string
}

export interface Sorting {
  /** The group sorted into; undefined for the loose categories. */
  fieldId?: string
  model: string
  doing?: 'sorting' | 'describing'
  done: number
  total: number
  suggestions: Suggestion[]
  /** What the user doesn't want, as `keyOf`. */
  refused: ReadonlySet<string>
  /** Books that fit none, or that the model said nothing of. */
  unplaced: number
  error?: string
  /** What was last put in place, to take back. */
  applied?: Suggestion[]
}

export const keyOf = (s: Suggestion) => `${s.itemId} ${s.category}`

export function byCategory(suggestions: readonly Suggestion[]): [string, Suggestion[]][] {
  const all = new Map<string, Suggestion[]>()
  for (const s of suggestions) all.set(s.category, [...(all.get(s.category) ?? []), s])
  return [...all]
}

const NOTHING: Sorting = {
  model: '',
  done: 0,
  total: 0,
  suggestions: [],
  refused: new Set(),
  unplaced: 0,
}

async function ask<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    headers: { 'x-urdr': '1' },
    signal,
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  })
  if (!response.ok) throw new Error(await response.text())
  return (response.status === 204 ? undefined : await response.json()) as T
}

export const localModels = () => ask<string[]>('/ai/models')

/** The books in a group's categories, or in the loose ones. */
export const namesIn = (item: Item, fieldId?: string) =>
  (fieldId ? item.fields?.[fieldId] : item.tags) ?? []

export const workOf = (library: Library, item: Item): Work => ({
  title: item.title,
  by: library
    .creditsOf(item)
    .map((c) => c.person.name)
    .join(', '),
  year: item.year,
  about: item.notes,
})

/** Some of the books in it, from all through, as those added together are often alike. */
function examplesIn(library: Library, category: CategoryRef) {
  const all = library.allItems().filter((i) => i.type === 'book' && inCategory(i, category))
  const step = Math.max(1, all.length / EXAMPLES)
  return Array.from(
    { length: Math.min(EXAMPLES, all.length) },
    (_, i) => all[Math.floor(i * step)].title,
  )
}

/**
 * One run at a time, kept outside the page so that it goes on while the user looks at something
 * else. It only suggests: books go into categories when the user says so.
 */
class Sorter {
  private state = NOTHING
  private readonly listeners = new Set<() => void>()
  private stopping: AbortController | undefined

  readonly now = () => this.state
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  private set(patch: Partial<Sorting>) {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  stop = () => this.stopping?.abort()
  clear = () => {
    this.stop()
    this.set({ ...NOTHING, doing: undefined, error: undefined, applied: undefined })
  }
  refuse = (keys: string[], on: boolean) => {
    const refused = new Set(this.state.refused)
    for (const k of keys)
      if (on) refused.add(k)
      else refused.delete(k)
    this.set({ refused })
  }

  private async run(
    begin: Partial<Sorting>,
    total: number,
    work: (signal: AbortSignal) => Promise<void>,
  ) {
    if (this.state.doing) return
    const stopping = (this.stopping = new AbortController())
    this.set({ ...NOTHING, error: undefined, applied: undefined, ...begin, total })
    try {
      await work(stopping.signal)
    } catch (e) {
      if (!stopping.signal.aborted) this.set({ error: e instanceof Error ? e.message : String(e) })
    } finally {
      this.set({ doing: undefined })
    }
  }

  /** Suggests where books go, among the group's categories that are described. */
  sort(
    library: Library,
    {
      fieldId,
      model,
      names,
      ids,
      one,
    }: {
      fieldId?: string
      model: string
      names: string[]
      ids: string[]
      one: boolean
    },
  ) {
    return this.run({ doing: 'sorting', fieldId, model }, ids.length, async (signal) => {
      const things = names.map((name) => ({
        name,
        description: library.descriptionOf({ fieldId, name }),
        examples: examplesIn(library, { fieldId, name }),
      }))
      for (let at = 0; at < ids.length; at += WORKS) {
        signal.throwIfAborted()
        const items = ids.slice(at, at + WORKS).flatMap((id) => library.getItem(id) ?? [])
        const asked: MatchAsk = { things, works: items.map((i) => workOf(library, i)), one }
        const found = await ask<(number[] | null)[]>('/ai/match', { ...asked, model }, signal)
        signal.throwIfAborted()
        const fresh = items.flatMap((item, i) =>
          (found[i] ?? [])
            .map((n) => names[n])
            .filter((name) => !inCategory(item, { fieldId, name }))
            .map((category) => ({ itemId: item.id, category })),
        )
        this.set({
          done: Math.min(at + WORKS, ids.length),
          suggestions: [...this.state.suggestions, ...fresh],
          unplaced: this.state.unplaced + items.filter((_, i) => !found[i]?.length).length,
        })
      }
    })
  }

  /** Writes descriptions for categories without one, as a start for the user's own. */
  draft(
    library: Library,
    {
      fieldId,
      model,
      group,
      names,
    }: {
      fieldId?: string
      model: string
      group: string
      names: string[]
    },
  ) {
    const missing = names.filter((name) => !library.descriptionOf({ fieldId, name }))
    return this.run({ doing: 'describing', fieldId, model }, missing.length, async (signal) => {
      for (let at = 0; at < missing.length; at += DRAFTS) {
        signal.throwIfAborted()
        const these = missing.slice(at, at + DRAFTS)
        const asked: DescribeAsk = {
          group,
          things: these.map((name) => ({ name, examples: examplesIn(library, { fieldId, name }) })),
          others: names.filter((n) => !these.includes(n)),
        }
        const found = await ask<(string | null)[]>('/ai/describe', { ...asked, model }, signal)
        signal.throwIfAborted()
        // Not over what the user has written meanwhile.
        const texts = these.flatMap((name, i) =>
          found[i] && !library.descriptionOf({ fieldId, name }) ? [[name, found[i]]] : [],
        )
        await library.describeCategories(fieldId, Object.fromEntries(texts))
        this.set({ done: Math.min(at + DRAFTS, missing.length) })
      }
    })
  }

  /** Tells the history the Norn apps share. What was done stays done if it can't be reached. */
  private keep(entry: Pick<HistoryEntry, 'did' | 'summary' | 'model' | 'changes'>) {
    return ask('/ai/kept', entry).catch((e: unknown) =>
      console.error('Keeping the AI history failed', e),
    )
  }

  private async place(library: Library, given: Suggestion[], on: boolean) {
    const { fieldId } = this.state
    for (const [name, all] of byCategory(given))
      await library.setCategory(
        all.map((s) => s.itemId),
        { fieldId, name },
        on,
      )
  }

  /** Puts the books in the categories suggested, but for those the user turned down. */
  async apply(library: Library) {
    const { suggestions, refused, fieldId, model } = this.state
    const wanted = suggestions.filter((s) => {
      const item = library.getItem(s.itemId)
      return !refused.has(keyOf(s)) && item && !inCategory(item, { fieldId, name: s.category })
    })
    const ids = [...new Set(wanted.map((s) => s.itemId))]
    const read = () => new Map(ids.map((id) => [id, namesIn(library.getItem(id)!, fieldId)]))
    const before = read()
    try {
      await this.place(library, wanted, true)
    } catch (e) {
      return this.set({ error: e instanceof Error ? e.message : String(e) })
    }
    const after = read()
    this.set({ suggestions: [], refused: new Set(), applied: wanted, total: 0, error: undefined })
    const field = fieldId ?? LOOSE_CATEGORIES
    await this.keep({
      did: 'sort books into categories',
      summary: `Put ${ids.length === 1 ? 'a book' : `${ids.length} books`} in categories`,
      model,
      changes: ids.map((id) => ({
        path: `items/${id}.json#${field}`,
        before: before.get(id),
        after: after.get(id),
      })),
    })
  }

  async undo(library: Library) {
    const { applied } = this.state
    if (!applied) return
    try {
      await this.place(library, applied, false)
      this.set({ applied: undefined, suggestions: applied })
      const count = new Set(applied.map((s) => s.itemId)).size
      await this.keep({
        did: 'undo',
        summary: `Took ${count === 1 ? 'a book' : `${count} books`} back out of categories`,
      })
    } catch (e) {
      this.set({ error: e instanceof Error ? e.message : String(e) })
    }
  }
}

export const sorter = new Sorter()
export const useSorting = () => useSyncExternalStore(sorter.subscribe, sorter.now)

/** Where a group is sorted. */
export const sortUrl = (fieldId?: string) => `/sort${fieldId ? `?group=${fieldId}` : ''}`
