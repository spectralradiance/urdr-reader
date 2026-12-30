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

In the desktop app, pages open in tabs (the button beside Settings, Ctrl+T, Ctrl+W, Ctrl+Tab, or Ctrl+click a link), and notes
can sit beside the book while you read (`n`); they are the book's own notes in the library.

The desktop app also plays music: the songs in your music folder, which it reads and never
changes, by genre, album, artist, song or playlist, and Bandcamp albums in Bandcamp's own player. Music
goes on while you read. It has foobar2000's 18-band equalizer, which also opens its presets, a few
other effects, and visualizations: spectrum, spectrogram, oscilloscope and level meters. Albums in your library, such as ones you like, are shown in the
same list whether or not you have the files, with links to Bandcamp, Encyclopaedia Metallum and
DarkLyrics.

It also keeps your library, which used to be a separate app, Fylgja: every book you own, want
or have read, with categories, ratings, reviews, dates, series, quotes, a yearly goal and a year
in books. Books can be laid out under the categories of any group, with every filter still working. Books you open in the reader join it by themselves. It imports a Goodreads export or
any CSV, and can sync through a Git repository of your own, Dropbox or Google Drive.

Urdr is one of three Norn apps: **Verdandi Writer** is for writing and **Skuldr Social** for
publishing and people. See [docs/PLAN.md](docs/PLAN.md) for the plan.

## Getting started

```bash
npm install
npm run library   # downloads + processes the books in scripts/build-library/collections/*.json
npm run dev           # in the browser
npm run desktop       # as a desktop app (Electron)
npm run desktop:dev   # the desktop app with live editing, on a separate trial library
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

## Your library and sync

The library is a folder of JSON files in the browser's private storage: `items/`, `people/`,
`fields/` (your category groups) and `goals/`. With a private repository and an access token
(Settings), those files sync through [git-sync](../norns-kit/packages/git-sync), as Verdandi's do:
on opening the app, shortly after a change, every five minutes, on returning, on leaving and when
the network is back. Edits to different things merge; two edits to the same thing are listed so
you can choose. Reading progress and quotes sync. Feeds don't. Nor do music playlists and favourites, which the
desktop app keeps in `music.json` in the library folder, or what you've listened to, which it adds to
`listening.jsonl` there; Bandcamp albums are library items, and do.

### Ebooks

Your own EPUB, PDF, Markdown and text files sync too, through GitHub (`src/fylgja/sync/bookSync.ts`).
They're in `books/` in the same repository, named `Title - Author (id).epub`, where the ID comes from
the file's contents. Each is sent once and fetched by the devices that lack it; Settings can leave
that to when you ask for a book. GitHub takes no file over 100 MB, so one over 20 MB is stored as
`….part1of3` and so on; joined in order, the parts are the file. Deleting a book from one device
leaves it in the repository. GitHub advises keeping a repository under 5 GB.

The desktop app also keeps every ebook as an ordinary file in `books/` in the library folder,
wherever it was added from, and adds what you put there.

### Cloud drives

Settings can also use Dropbox or Google Drive in place of a repository, with the same merging. The
files go in an `Urdr` folder there, and Urdr can't see the rest of the drive. Google Drive works in
the desktop app only, as Google gives a browser no lasting sign-in.

Dropbox and Google each want the app registered with them once, by whoever builds it. It's free,
and one registration can serve Verdandi too: its README says how to make them. Put them in
`.env.local`, which Git ignores, and build again:

```
VITE_DROPBOX_KEY=…
VITE_GOOGLE_CLIENT_ID=…
VITE_GOOGLE_CLIENT_SECRET=…
```

`src/fylgja/readerBridge.ts` keeps the reader's database and the library's files level.

Goodreads has no public API, so its shelves come in through its export file (My Books → Import
and export), and a CSV in the same columns goes out from Settings.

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
src/features/            discover, files, reader, quotes, feeds
src/features/music/      the music pages and player (the folder itself is read by desktop/music.ts)
src/features/notes/      notes beside the page
src/ui/tabs.ts           the desktop app's tabs
src/fylgja/              the library: files, search index, import, Git sync, reader bridge, pages
worker/                  Cloudflare Worker (assets + allowlisted proxy)
desktop/                 Electron app: its window, its files, and the Worker's feed routes run locally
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
