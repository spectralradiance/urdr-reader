import { describe, expect, it } from 'vitest'
import { lookUpBandcamp, parseRelease } from './bandcamp.ts'

const page = (title: string, type = 'a') => `
  <meta property="og:title" content="${title}">
  <meta property="og:image" content="https://f4.bcbits.com/img/a1_5.jpg">
  <meta name="bc-page-properties" content="{&quot;item_type&quot;:&quot;${type}&quot;,&quot;item_id&quot;:42}">`

describe('a Bandcamp page', () => {
  it('gives the album its player needs', () => {
    expect(
      parseRelease(
        page('Rock &amp; Moss, by The Artist, by Night'),
        'https://a.bandcamp.com/album/b',
      ),
    ).toEqual({
      id: 'album/42',
      title: 'Rock & Moss, by The Artist',
      artist: 'Night',
      url: 'https://a.bandcamp.com/album/b',
      image: 'https://f4.bcbits.com/img/a1_5.jpg',
    })
    expect(parseRelease(page('Song, by X', 't'), '')?.id).toBe('track/42')
  })

  it('says when its player would be refused', () => {
    const info = (on: boolean) => `<script data-embed="{&quot;public_embeddable&quot;:${on}}">`
    expect(parseRelease(page('Song, by X') + info(false), '')?.embeds).toBe(false)
    expect(parseRelease(page('Song, by X') + info(true), '')).not.toHaveProperty('embeds')
  })

  it('is nothing when the page isn’t an album', () => {
    expect(parseRelease('<title>Hi</title>', '')).toBeNull()
    expect(parseRelease(page('A band', 'i'), '')).toBeNull()
  })

  it('is only looked up on Bandcamp', async () => {
    const refuse = () => {
      throw new Error('fetched')
    }
    for (const url of [
      'nonsense',
      'https://example.com/album/x',
      'https://notbandcamp.com/album/x',
      'https://a.bandcamp.com/',
    ])
      expect((await lookUpBandcamp(url, refuse)).status).toBe(400)
  })
})
