# Urdr Reader

One calm place to read anything long, shown in-app. Today it reads public-domain books from
Project Gutenberg, starting with mythology and epics, with scroll and paged reading, a real
table of contents, and a feed reader: follow any RSS or Atom feed (Substack, blogs, news
sites), group them with tags, filter out what you don't want, import and export OPML,
and read the articles in-app, in full when the feed carries them. Any chapter or article
can be read aloud, sentence by sentence, with the sentence highlighted, in the device's voices or
in Kokoro's neural English voices, made on the device (on the GPU where it can). You can add your own
DRM-free EPUBs, PDFs, Markdown and text files to the library, where they're stored on the device and can be
searched, sorted, filtered and renamed; PDFs open page by page, as printed, or reflowed as
text for those that read better that way. Next come full-text extraction for excerpt-only feeds, Wikipedia and
offline reading. It has no social features and keeps your data on your device.

Urdr is one of three Norn apps: **Verdandi Writer** is for writing and **Skuldr Social** for
publishing and people. See [docs/PLAN.md](docs/PLAN.md) for the plan.

## Getting started

```bash
npm install
npm run library   # downloads + processes the books in scripts/build-library/collections/*.json
npm run dev
```

`npm run library` caches EPUBs in `.cache/epub/` and waits 2 s between downloads, following
Gutenberg's [robot policy](https://www.gutenberg.org/policy/robot_access.html). Re-runs reuse
the cache. Useful flags:

- `-- --only 2199,1727`: rebuild specific ebooks.
- `-- --refresh`: re-download.
- `GUTENBERG_MIRROR=https://...`: use a mirror.

Output goes to `public/library/`, which is git-ignored: `catalog.json` plus
`books/pg{n}/{manifest.json, ch-N.html, images/, cover, license.html}`. Books whose table of
contents looks wrong are listed in `.cache/library-report.md`.

## Adding books

Add entries to a file in `scripts/build-library/collections/`, or add a new collection file,
then run `npm run library`. Only add titles that Gutenberg marks as not copyrighted (Gutendex
shows this as `copyright: false`).

## Deploying (Cloudflare)

One Worker serves the built app and the library as static assets, plus two `/proxy/*`
routes (`worker/index.ts`):

- `/proxy/feed` fetches RSS and Atom feeds for the web build, because most sites send no
  CORS headers. It stores nothing, refuses private and local addresses, caps size and time,
  and only ever returns a feed, so it isn't an open proxy (`worker/feed.ts`; the Vite dev
  server runs the same code, plus a DNS check). Desktop and mobile builds will fetch feeds
  directly.
- `/proxy/substack-profile` looks up the publications a Substack user shows publicly on
  their profile, so you can follow them in one go. It only ever calls substack.com for
  one valid handle and returns names, feed addresses and logos. Substack doesn't document
  this endpoint, so it may change (`worker/substackProfile.ts`).
- `/proxy/gutendex` is a cached route to Gutendex, for on-demand imports later.

```bash
npx wrangler login
npm run deploy    # vite build (copies public/library into dist) + wrangler deploy
```

Deploy from a machine that has run `npm run library`. Don't fetch from Gutenberg in CI on
every deploy. When the library outgrows Workers static assets (20k files, 25 MiB per file),
move it to R2 and set `VITE_LIBRARY_URL`.

## Layout

```
scripts/build-library/   EPUB → static library (Node)
src/books/               shared types, EPUB parser + serializer (Node and browser), hosted-library hooks
src/db/                  Dexie (IndexedDB): positions, shelf, quotes, followed feeds, settings
src/feeds/               feed engine: RSS/Atom parsing, sources and articles in Dexie, article cleanup
src/features/            discover, library, reader, quotes, feeds
worker/                  Cloudflare Worker (assets + allowlisted proxy)
```

## Attribution

Books come from [Project Gutenberg](https://www.gutenberg.org). They are public domain in the
USA. Each book page cites its Gutenberg ebook number and links to the original and its license.

## License

The code is [GPL-3.0-or-later](LICENSE). Forks and modified versions you distribute must
also be released under the GPL. An [additional permission](LICENSE-EXCEPTION) allows
distribution through app stores such as Apple's, as long as the source stays freely
available elsewhere. Contributions are accepted under the same terms. The books keep their
own terms (see *Attribution*).
