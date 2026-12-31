import { expect, it } from 'vitest'
import { peopleIn } from './topics.ts'

it('takes the people out of a credit written as prose', () => {
  expect(peopleIn('Karen Washington, on Green Dreamer')).toEqual(['Karen Washington'])
  expect(peopleIn('Jenny Odell, interview, Emergence Magazine')).toEqual(['Jenny Odell'])
  expect(peopleIn('Josh Schrei, The Emerald')).toEqual(['Josh Schrei'])
  expect(peopleIn('Elaine Gan, Nils Bubandt and Anna Tsing')).toHaveLength(3)
  for (const whole of ['Center for Humans and Nature', 'Black Coffee and Theology'])
    expect(peopleIn(whole)).toEqual([whole])
  expect(peopleIn('For the Wild')).toEqual(['For the Wild'])
})
