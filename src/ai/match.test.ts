import { describe, expect, it } from 'vitest'
import { matchPrompt, readDescriptions, readMatches, type MatchAsk } from './match.ts'

const ask: MatchAsk = {
  things: [
    { name: 'Water', description: 'Rivers and seas', examples: ['The Sea Around Us'] },
    { name: 'UM 2', description: 'Order' },
    { name: 'Rest', description: 'Winter and sleep' },
  ],
  works: [{ title: 'Wintering', by: 'Katherine May', year: 2020 }, { title: 'Dune' }],
  one: false,
}

describe('matching works to descriptions', () => {
  it('tells the model of each, by number', () => {
    const { text } = matchPrompt(ask)
    expect(text).toContain('1. Water: Rivers and seas Already in it: The Sea Around Us.')
    expect(text).toContain('1. Wintering (by Katherine May, 2020)')
  })

  it('reads the answer, however it is dressed up', () => {
    expect(readMatches('Here you go:\n1: 3, 1\n2: 0', ask)).toEqual([[2, 0], []])
    expect(readMatches('**1**: 3 (Rest, 2 of them)\n2. 2 UM 2', ask)).toEqual([[2], [1]])
  })

  it('takes only numbers there are, and knows what was left out', () => {
    expect(readMatches('1: 9, 3, 3\n7: 1', ask)).toEqual([[2], undefined])
    expect(readMatches('1: 3, 1\n2: 1', { ...ask, one: true })).toEqual([[2], [0]])
  })

  it('reads descriptions', () => {
    const things = [
      { name: 'Water', examples: [] },
      { name: 'Rest', examples: [] },
    ]
    expect(
      readDescriptions('1: Water: Of rivers: and seas.\n', { group: 'g', things, others: [] }),
    ).toEqual(['Of rivers: and seas.', undefined])
  })
})
