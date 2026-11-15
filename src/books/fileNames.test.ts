import { describe, expect, it } from 'vitest'
import { chooseMeta, cleanName, metaFromFileName } from './fileNames.ts'

describe('metaFromFileName', () => {
  it.each([
    ['William Gibson - Neuromancer.pdf', 'Neuromancer', ['William Gibson']],
    [
      'Phil Hine - Prime Chaos_ Adventures in Chaos Magic (2004).pdf',
      'Prime Chaos: Adventures in Chaos Magic',
      ['Phil Hine'],
    ],
    [
      'The Hero with a Thousand Faces - Joseph Campbell.epub',
      'The Hero with a Thousand Faces',
      ['Joseph Campbell'],
    ],
    [
      'Homer - Odyssey [trans. Fagles] (Penguin, 1996).epub',
      'Odyssey [trans. Fagles] (Penguin, 1996)',
      ['Homer'],
    ],
    ['pbrt_3rd_edition.pdf', 'pbrt 3rd edition', []],
    ['Full-Catastrophe-Living-PDFDrive-.pdf', 'Full Catastrophe Living', []],
    ['Homeric Hymns Demeter.pdf', 'Homeric Hymns Demeter', []],
  ])('%s', (file, title, authors) => expect(metaFromFileName(file)).toEqual({ title, authors }))
})

it('cleanName turns underscore-colons back into colons', () =>
  expect(cleanName('Mythos_ A Retelling.epub')).toBe('Mythos: A Retelling'))

describe('chooseMeta', () => {
  it('ignores junk embedded titles and the author that came with them', () =>
    expect(
      chooseMeta('William Gibson - Neuromancer.pdf', { title: 'Index', authors: ['lambdacore'] }),
    ).toEqual({ title: 'Neuromancer', authors: ['William Gibson'] }))

  it('keeps a real embedded title even when the file name is terse', () =>
    expect(
      chooseMeta('pbrt_3rd_edition.pdf', {
        title: 'Physically Based Rendering: From Theory to Implementation',
        authors: ['Matt Pharr'],
      }),
    ).toEqual({
      title: 'Physically Based Rendering: From Theory to Implementation',
      authors: ['Matt Pharr'],
    }))

  it('keeps a short embedded title that matches the file name', () =>
    expect(chooseMeta('beowulf.pdf', { title: 'Beowulf', authors: [] }).title).toBe('Beowulf'))

  it('rejects word-processor titles', () =>
    expect(
      chooseMeta('essays.pdf', { title: 'Microsoft Word - essays final.doc', authors: ['jsmith'] }),
    ).toEqual({ title: 'essays', authors: [] }))
})
