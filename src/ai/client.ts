/** Asks the desktop part of the app, which passes it to a model on the computer (desktop/ai.ts). */
export async function ask<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    headers: { 'x-urdr': '1' },
    signal,
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  })
  if (!response.ok) throw new Error(await response.text())
  return (response.status === 204 ? undefined : await response.json()) as T
}

/** Tells the history the Norn apps share. What was done stays done if it can't be reached. */
export const keep = (entry: {
  did: string
  summary: string
  model?: string
  changes?: { path: string; before: unknown; after: unknown }[]
}) =>
  ask('/ai/kept', entry).catch((e: unknown) => console.error('Keeping the AI history failed', e))
