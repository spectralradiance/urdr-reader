import { beforeAll, expect, it, vi } from 'vitest'

beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  vi.stubGlobal('location', { protocol: 'https:' })
})

const tab = (id: string) => ({ id, url: '/', title: id, y: 0 })

it('brings the next tab to the front when the one in front closes', async () => {
  const { withoutTab } = await import('./tabs.ts')
  const tabs = [tab('a'), tab('b'), tab('c')]
  expect(withoutTab({ tabs, active: 'b' }, 'b').active).toBe('c')
  expect(withoutTab({ tabs, active: 'c' }, 'c').active).toBe('b')
  expect(withoutTab({ tabs, active: 'a' }, 'c').active).toBe('a')
})

it('never leaves the window with no tab', async () => {
  const { withoutTab } = await import('./tabs.ts')
  const left = withoutTab({ tabs: [tab('a')], active: 'a' }, 'a')
  expect(left.tabs).toHaveLength(1)
  expect(left.active).toBe(left.tabs[0].id)
})

it('names a page by its address until it names itself', async () => {
  const { defaultTitle } = await import('./tabs.ts')
  expect([defaultTitle('/add?q=iliad'), defaultTitle('/music?view=songs')]).toEqual([
    'Discover',
    'Music',
  ])
})
