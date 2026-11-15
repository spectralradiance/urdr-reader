import { DOMParser } from 'linkedom'
import { describe, expect, it } from 'vitest'
import { buildOpml, parseOpml } from './opml.ts'

const parser = new DOMParser() as unknown as { parseFromString(s: string, t: string): Document }

const sample = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>My feeds</title></head>
  <body>
    <outline text="Newsletters">
      <outline text="Essays">
        <outline type="rss" text="Example Letters" xmlUrl="https://example.substack.com/feed" htmlUrl="https://example.substack.com"/>
      </outline>
      <outline type="rss" title="A Blog" text="ignored" xmlUrl="https://blog.example.com/atom.xml" category="tech, /longform"/>
    </outline>
    <outline type="rss" text="Loose" xmlUrl="https://loose.example.com/rss"/>
    <outline type="rss" text="Duplicate" xmlUrl="https://loose.example.com/rss"/>
    <outline type="rss" text="Bad" xmlUrl="javascript:alert(1)"/>
  </body>
</opml>`

describe('parseOpml', () => {
  it('turns folders and categories into tags, and skips duplicates and non-http URLs', () => {
    expect(parseOpml(sample, parser)).toEqual([
      {
        title: 'Example Letters',
        xmlUrl: 'https://example.substack.com/feed',
        htmlUrl: 'https://example.substack.com/',
        tags: ['Newsletters', 'Essays'],
      },
      {
        title: 'A Blog',
        xmlUrl: 'https://blog.example.com/atom.xml',
        htmlUrl: null,
        tags: ['Newsletters', 'tech', 'longform'],
      },
      { title: 'Loose', xmlUrl: 'https://loose.example.com/rss', htmlUrl: null, tags: [] },
    ])
  })

  it('rejects files that are not OPML', () =>
    expect(() => parseOpml('<html><p>hi</p></html>', parser)).toThrow(/not OPML/))
})

it('buildOpml round-trips through parseOpml', () => {
  const entries = [
    {
      title: 'Fish & "Chips"',
      xmlUrl: 'https://a.example.com/feed?x=1&y=2',
      htmlUrl: 'https://a.example.com/',
      tags: ['food', 'uk'],
    },
    { title: null, xmlUrl: 'https://b.example.com/rss', htmlUrl: null, tags: [] },
  ]
  const xml = buildOpml('Urdr feeds', entries, new Date(0))
  expect(xml).toContain('<title>Urdr feeds</title>')
  expect(parseOpml(xml, parser)).toEqual([
    entries[0],
    {
      title: 'https://b.example.com/rss',
      xmlUrl: 'https://b.example.com/rss',
      htmlUrl: null,
      tags: [],
    },
  ])
})
