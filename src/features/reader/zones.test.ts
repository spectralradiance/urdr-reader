import { expect, it } from 'vitest'
import { zoneAt } from './zones.ts'

it('turns the page at the sides, and shows the menu between them', () => {
  expect([0, 299, 300, 500, 700, 701, 1000].map((x) => zoneAt(x, 1000, true))).toEqual([
    'previous',
    'previous',
    'menu',
    'menu',
    'menu',
    'next',
    'next',
  ])
})

it('shows the menu everywhere when the sides don’t turn pages', () => {
  expect([0, 500, 1000].map((x) => zoneAt(x, 1000, false))).toEqual(['menu', 'menu', 'menu'])
})
