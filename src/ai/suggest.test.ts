import { expect, it } from 'vitest'
import { readMarks, readPicks, readSubjects, readWhys } from './suggest.ts'

const asked = {
  aim: { name: 'Stone', has: [] },
  works: [{ title: 'Timefulness' }, { title: 'Dune' }, { title: 'Underland' }],
}

it('reads what was picked, and only what there was to pick from', () => {
  expect(readPicks('1, 3, 3, 9', asked)).toEqual([0, 2])
  expect(readPicks('0', asked)).toEqual([])
})
it('reads marks, with nothing for one passed over', () => {
  expect(readMarks('1: 10\n3: 85', asked)).toEqual([10, 0, 10])
})
it('reads reasons', () => {
  expect(
    readWhys(
      '1: Rocks: as time.\n2: Dune (Herbert): A desert.\n3: Underland is about depth.',
      asked,
    ),
  ).toEqual(['Rocks: as time.', 'A desert.', 'Underland is about depth.'])
})
it('reads subjects, without what decorates them or goes on too long', () => {
  expect(
    readSubjects(
      '1. "Geology"\n- **Deep time**\nGeology\nHere are the headings that you asked for',
    ),
  ).toEqual(['Geology', 'Deep time'])
})
