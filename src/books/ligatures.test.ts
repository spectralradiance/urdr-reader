import { expect, it } from 'vitest'
import { repairLigatures } from './ligatures.ts'

const c = (code: number) => String.fromCodePoint(code)
const US = c(0x1f) // the placeholder some fonts give for an unmapped ligature

it('expands proper ligatures', () =>
  expect(repairLigatures([`${c(0xfb01)}nal ${c(0xfb02)}ight e${c(0xfb00)}ort`])).toEqual([
    'final flight effort',
  ]))

it('resolves placeholder glyphs from the document’s own words', () => {
  const doc = [
    `half the crowd wore ${US}ltration masks; ${US}nally he settled`,
    `an in${US}ux of sailors`,
    'the influx grew and filtration failed, finally',
  ]
  expect(repairLigatures(doc).slice(0, 2)).toEqual([
    'half the crowd wore filtration masks; finally he settled',
    'an influx of sailors',
  ])
})

it('handles placeholders that stand for just the f, as in this book', () =>
  expect(repairLigatures([`wore ${US}iltration masks; ${US}inally; an in${US}lux`])).toEqual([
    'wore filtration masks; finally; an influx',
  ]))

it('handles private-use placeholders too', () =>
  expect(repairLigatures([`the ${c(0xe00a)}ght`, 'a fight'])[0]).toBe('the fight'))

it('falls back to "fi" for words seen nowhere else', () =>
  expect(repairLigatures([`a ${US}zzle`])).toEqual(['a fizzle']))

it('leaves clean text alone', () => expect(repairLigatures(['plain text'])).toEqual(['plain text']))
