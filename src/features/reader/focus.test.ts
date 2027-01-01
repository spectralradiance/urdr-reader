import { expect, it } from 'vitest'
import { isPoem } from './focus.ts'

it('knows a poem by what the library calls it', () => {
  expect(['Poem', 'Prose poem', 'poems'].map(isPoem)).toEqual([true, true, true])
  expect(['Essay', 'Book', 'Poemless', undefined].map(isPoem)).toEqual([false, false, false, false])
})
