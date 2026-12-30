import { describe, expect, it } from 'vitest'
import { mendNames } from './names.ts'

const mended = (title: string, artist = 'A', album = 'B') => {
  const t = mendNames({ path: 'x.mp3', title, artist, album, size: 1, mtime: 1 })
  return [t.title, t.artist, t.album]
}

describe('mendNames', () => {
  it('turns misread Russian and Ukrainian back', () => {
    expect(mended('Îé, òî íå âå÷åð...', 'Àðêîíà', 'Ðóñü (Demo)')).toEqual([
      'Ой, то не вечер...',
      'Аркона',
      'Русь (Demo)',
    ])
    expect(mended('Íåáî Ó Íàøèõ Íiã (Skies At Our Feet)')[0]).toBe(
      'Небо У Наших Нiг (Skies At Our Feet)',
    )
  })

  it('takes short names as misread only beside a longer one', () => {
    expect(mended('ß', 'Àðêîíà')[0]).toBe('Я')
    expect(mended('ß')[0]).toBe('ß')
  })

  it('leaves names that really have such letters', () => {
    for (const name of ['Árstíðir', 'Jääportit', 'Týr', 'ØØ Void', 'Mötley Crüe', 'Níðhöggr'])
      expect(mended(name, name, name)).toEqual([name, name, name])
    expect(mended('Небо', 'Аркона')).toEqual(['Небо', 'Аркона', 'B'])
    expect(mended('Hoppípolla', 'Sigur Rós', 'Í Fríkirkjunni')[0]).toBe('Hoppípolla')
  })
})
