import { DOMParser } from 'linkedom'
import { describe, expect, it } from 'vitest'
import { looksFull, parseFeed } from './parse.ts'
import { hashId, httpUrl, toPlainText } from './text.ts'

const parser = new DOMParser() as unknown as { parseFromString(s: string, t: string): Document }
const long = (words: number) => `<p>${'word '.repeat(words)}</p>`

const substack = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/" version="2.0">
<channel>
  <title><![CDATA[Example Letters]]></title>
  <description><![CDATA[Essays about old books]]></description>
  <link>https://example.substack.com</link>
  <image><url>https://substackcdn.com/icon.png</url><title>Example</title></image>
  <generator>Substack</generator>
  <item>
    <title><![CDATA[On the Odyssey]]></title>
    <description><![CDATA[Why Homer still works]]></description>
    <link>https://example.substack.com/p/on-the-odyssey</link>
    <guid isPermaLink="false">https://example.substack.com/p/on-the-odyssey</guid>
    <dc:creator><![CDATA[Jane Writer]]></dc:creator>
    <pubDate>Fri, 13 Nov 2026 12:00:00 GMT</pubDate>
    <enclosure url="https://substackcdn.com/cover.jpg" length="0" type="image/jpeg"/>
    <content:encoded><![CDATA[${long(400)}<img src="https://substackcdn.com/a.jpg">]]></content:encoded>
  </item>
  <item>
    <title>Paid post</title>
    <description>Only subscribers</description>
    <link>https://example.substack.com/p/paid</link>
    <guid isPermaLink="false">paid-1</guid>
    <pubDate>Thu, 12 Nov 2026 12:00:00 GMT</pubDate>
    <content:encoded><![CDATA[${long(300)}<p>Keep reading with a 7-day free trial</p>]]></content:encoded>
  </item>
</channel>
</rss>`

describe('parseFeed', () => {
  it('reads a Substack RSS feed, full text included', () => {
    const feed = parseFeed(substack, parser, 'https://example.substack.com/feed')
    expect(feed).toMatchObject({
      title: 'Example Letters',
      siteUrl: 'https://example.substack.com/',
      description: 'Essays about old books',
      icon: 'https://substackcdn.com/icon.png',
    })
    expect(feed.items).toHaveLength(2)
    const [first, paid] = feed.items
    expect(first).toMatchObject({
      guid: 'https://example.substack.com/p/on-the-odyssey',
      url: 'https://example.substack.com/p/on-the-odyssey',
      title: 'On the Odyssey',
      author: 'Jane Writer',
      summary: 'Why Homer still works',
      fullText: true,
      image: 'https://substackcdn.com/cover.jpg',
      publishedAt: Date.parse('2026-11-13T12:00:00Z'),
    })
    expect(first.contentHtml).toContain('<img src="https://substackcdn.com/a.jpg">')
    expect(paid.fullText).toBe(false)
  })

  it('reads Atom, with html and xhtml content', () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>A Blog</title>
  <subtitle>Notes</subtitle>
  <link href="https://blog.example.com/"/>
  <link rel="self" href="https://blog.example.com/atom.xml"/>
  <author><name>Sam</name></author>
  <entry>
    <title type="html">Fish &amp;amp; chips</title>
    <link rel="alternate" href="/posts/fish"/>
    <id>tag:blog.example.com,2026:fish</id>
    <updated>2026-11-01T09:00:00Z</updated>
    <category term="food" label="Food"/>
    <content type="html">&lt;p&gt;Hello &lt;b&gt;world&lt;/b&gt;&lt;/p&gt;</content>
  </entry>
  <entry>
    <title>Inline</title>
    <id>urn:2</id>
    <link href="https://blog.example.com/posts/inline"/>
    <published>2026-10-01T09:00:00Z</published>
    <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Inline <em>markup</em></p></div></content>
  </entry>
</feed>`
    const feed = parseFeed(atom, parser, 'https://blog.example.com/atom.xml')
    expect(feed.title).toBe('A Blog')
    expect(feed.siteUrl).toBe('https://blog.example.com/')
    const [fish, inline] = feed.items
    expect(fish).toMatchObject({
      guid: 'tag:blog.example.com,2026:fish',
      url: 'https://blog.example.com/posts/fish',
      title: 'Fish & chips',
      author: 'Sam',
      summary: 'Hello world',
      contentHtml: '<p>Hello <b>world</b></p>',
      categories: ['Food'],
      publishedAt: Date.parse('2026-11-01T09:00:00Z'),
    })
    expect(inline.contentHtml).toContain('<em>markup</em>')
  })

  it('reads RSS 1.0 (RDF)', () => {
    const rdf = `<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel rdf:about="https://old.example.com/"><title>Old site</title><link>https://old.example.com/</link></channel>
  <item rdf:about="https://old.example.com/1"><title>First</title><link>https://old.example.com/1</link><dc:date>2026-01-02T00:00:00Z</dc:date></item>
</rdf:RDF>`
    const feed = parseFeed(rdf, parser, 'https://old.example.com/rss')
    expect(feed.title).toBe('Old site')
    expect(feed.items[0]).toMatchObject({
      url: 'https://old.example.com/1',
      title: 'First',
      publishedAt: Date.parse('2026-01-02T00:00:00Z'),
    })
  })

  it('drops non-http links', () => {
    const feed = parseFeed(
      `<rss><channel><title>x</title><item><title>t</title><link>javascript:alert(1)</link><guid>g</guid></item></channel></rss>`,
      parser,
      'https://x.example.com/feed',
    )
    expect(feed.items[0].url).toBeNull()
  })
})

describe('looksFull', () => {
  it('takes separate content as the whole article, even a short one', () =>
    expect(looksFull(long(60), 'A subtitle')).toBe(true))
  it('rejects content that barely adds to the summary', () =>
    expect(looksFull('<p>The first paragraph only.</p>', 'The first paragraph')).toBe(false))
  it('rejects "read more" endings and paywalls', () => {
    expect(looksFull(`${long(400)}<a href="#">Read more…</a>`, null)).toBe(false)
    expect(looksFull(`${long(400)}<p>Keep reading with a 7-day free trial</p>`, null)).toBe(false)
  })
  it('needs a long description when there is no separate content', () => {
    expect(looksFull(null, '<p>Short teaser</p>')).toBe(false)
    expect(looksFull(null, long(400))).toBe(true)
  })
})

it('falls back to the content when the summary is just "..."', () => {
  const xml = `<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>x</title>
    <item><guid>g</guid><description>...</description><content:encoded><![CDATA[<p>Real words</p>]]></content:encoded></item>
  </channel></rss>`
  expect(parseFeed(xml, parser, 'https://x.example.com/feed').items[0].summary).toBe('Real words')
})

describe('text helpers', () => {
  it('toPlainText strips tags and decodes entities', () =>
    expect(toPlainText('<p>Fish &amp; chips&#8217; <b>now</b></p>')).toBe('Fish & chips’ now'))
  it('toPlainText truncates', () => expect(toPlainText('abcdef', 4)).toBe('abc…'))
  it('httpUrl resolves relative URLs and refuses other schemes', () => {
    expect(httpUrl('/a', 'https://x.example.com/b/')).toBe('https://x.example.com/a')
    expect(httpUrl('javascript:alert(1)')).toBeNull()
  })
  it('hashId is stable and short', () => {
    expect(hashId('https://x.example.com/feed')).toBe(hashId('https://x.example.com/feed'))
    expect(hashId('a')).not.toBe(hashId('b'))
    expect(hashId('a').length).toBeLessThanOrEqual(11)
  })
})

describe('podcasts', () => {
  const show = (items: string) => `<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
    xmlns:podcast="https://podcastindex.org/namespace/1.0" version="2.0"><channel>
    <title>Example Show</title><link>https://show.example.org</link>
    <itunes:image href="https://show.example.org/art.jpg"/>${items}</channel></rss>`
  const episode = (n: number, more = '') => `<item><title>Episode ${n}</title><guid>e${n}</guid>
    <pubDate>Fri, 13 Nov 2026 12:00:00 GMT</pubDate><itunes:duration>01:45:26</itunes:duration>
    <enclosure url="http://cdn.example.org/${n}.mp3?a=1" length="9" type="audio/mpeg"/>${more}</item>`

  it('reads an episode’s recording, length and transcripts', () => {
    const feed = parseFeed(
      show(
        episode(
          1,
          '<itunes:image href="https://show.example.org/1.jpg"/><podcast:transcript url="https://show.example.org/1.vtt" type="text/vtt"/>',
        ),
      ),
      parser,
      'https://show.example.org/feed',
    )
    expect(feed.icon).toBe('https://show.example.org/art.jpg')
    expect(feed.items[0]).toMatchObject({
      audio: { url: 'https://cdn.example.org/1.mp3?a=1', seconds: 6326 },
      transcripts: [{ url: 'https://show.example.org/1.vtt', type: 'text/vtt' }],
      image: 'https://show.example.org/1.jpg',
    })
  })

  it('keeps the old episodes of a show, though not all of a blog’s posts', () => {
    const many = (item: (n: number) => string) =>
      parseFeed(
        show(Array.from({ length: 150 }, (_, i) => item(i)).join('')),
        parser,
        'https://show.example.org/feed',
      ).items.length
    expect(many((n) => episode(n))).toBe(150)
    expect(many((n) => `<item><title>Post ${n}</title><guid>p${n}</guid></item>`)).toBe(100)
  })

  it('has no recording for a picture or a film', () => {
    const feed = parseFeed(
      show(
        '<item><guid>a</guid><enclosure url="https://e.org/a.jpg" type="image/jpeg"/></item><item><guid>b</guid><enclosure url="https://e.org/b.mp4" type="video/mp4"/></item>',
      ),
      parser,
      'https://e.org/feed',
    )
    expect(feed.items.map((i) => i.audio)).toEqual([null, null])
  })
})
