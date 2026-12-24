import { vi } from 'vitest'
import { MemoryJsonCache, createFetcher } from './http.ts'

/** A fetcher for tests: fresh cache, no real waiting, a clock the test can move. */
export function testFetcher(minIntervalMs = 0) {
  let clock = 1_000_000
  const sleeps: number[] = []
  const getJson = createFetcher({
    source: 'Test',
    minIntervalMs,
    cache: new MemoryJsonCache(),
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms)
      clock += ms
    },
  })
  return { getJson, sleeps, advance: (ms: number) => (clock += ms) }
}

/** Answers every fetch with these responses in turn (the last one repeats). */
export function mockFetch(...responses: (() => Response)[]) {
  let i = 0
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => responses[Math.min(i++, responses.length - 1)]!())
}

export const urlOf = (spy: ReturnType<typeof mockFetch>, call = 0) =>
  new URL(String(spy.mock.calls[call]?.[0]))
