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

Books and other texts open on a page of the app, under its usual menu. **Focus** (`f`) opens the reader view,
with just the text, by the page or scrolling; `Esc` goes back. Poems are always on the page.

The menu has two parts. **Read** has the **Catalog** (every book you own, want or have read), the
**Library** (the ones you can open here, last read first, by category if you like), your lists, quotes and feeds, and **Analytics**, a year at a time; **Listen** has music (in the
desktop app), podcasts and background sounds.

In the desktop app, pages open in tabs in the bar at the top (the button beside Settings, Ctrl+T, Ctrl+W, Ctrl+Tab, or Ctrl+click a link), and notes
can sit beside the book while you read (`n`); they are the book's own notes in the library.

**Sort with AI**, in the desktop app's catalog, puts books in categories by what you say belongs in each. You
write a description for a category (or have one drafted from its name and books), and a model in Ollama on your
computer suggests which books go where (`src/ai/match.ts`, `desktop/ai.ts`). Nothing changes until you've looked
through the suggestions, and it can be undone. Nothing is sent to anyone else.

**Suggest with AI**, on a reading list, one of its sections, or a described category, has the same model choose
what to read for it from what it's about (`src/ai/suggest.ts`, `src/fylgja/features/suggest/`): from what's in
Urdr already, or new books. The model only chooses among books that are there: new ones come from Open Library,
which is sent subjects, and some of the titles and authors there already, to look for more like them.

The desktop app also plays music: the songs in your music folder, which it reads and never
changes, by genre, album, artist, song or playlist, and Bandcamp albums in Bandcamp's own player. Music
goes on while you read. It has foobar2000's 18-band equalizer, which also opens its presets, a few
other effects, and visualizations: spectrum, spectrogram, oscilloscope and level meters. Albums in your library, such as ones you like, are shown in the
same list whether or not you have the files, with links to Bandcamp, Encyclopaedia Metallum and
DarkLyrics. An album whose files aren't there can be played on Bandcamp, where its page is found through
MusicBrainz or pasted in; album pages on the website have this too.

Gjallarhorn, which keeps the Norn apps up to date, has a chat that can look things up in your library, whether
Urdr is open or not. It only reads.

Rain, waves, fire and other background sounds can play while you read, alone or mixed, from the music
button in the reader. They are made by
the browser as they play, so there is nothing to download.

**Discover** has every way to add something in one place: search Open Library (or MusicBrainz and TMDB, for
albums and films), upload files of your own, open a free book from Project Gutenberg, add one by hand or import a list.
A search also shows what you already have.

Each book has one page: its status, rating, categories and quotes, its contents, and the file it came from, to
download or delete. A free book you haven't opened has a shorter one until it joins your catalog.

It also keeps your library, which used to be a separate app, Fylgja: every book you own, want
or have read, with categories, ratings, reviews, dates, series, quotes, a yearly goal and a year
in books. Books can be laid out under the categories of any group, with every filter still working. Each book shows which copies you have (physical, Google Play, Kobo or a local file), read from categories such as "Kobo" or "Print: Poetry shelf", and can be filtered and grouped by them, or by what is missing: books with no local file, and books you have no copy of at all. Books you open in the reader join it by themselves. It imports a Goodreads export or
any CSV, and can sync straight between your computer and your other devices, or through a Git repository
of your own, Dropbox or Google Drive.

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
`fields/` (your category groups), `goals/`, `lists/` (reading lists) and `readings/`
(essays, poems, talks and films). With a private repository and an access token
(Settings), those files sync through [git-sync](../norns-kit/packages/git-sync), as Verdandi's do:
on opening the app, shortly after a change, every five minutes, on returning, on leaving and when
the network is back. Edits to different things merge; two edits to the same thing are listed so
you can choose. Reading progress and quotes sync. Feeds don't. Nor do music playlists and favourites, which the
desktop app keeps in `music.json` in the library folder, or what you've listened to, which it adds to
`listening.jsonl` there; Bandcamp albums are library items, and do.

### Straight from your computer

A phone or tablet can use the library on your computer with no service in between. In the desktop app,
turn on **Settings → Your other devices**. Urdr then also serves itself on port 47836, to this computer
only (`desktop/share.ts`), and a private network that your devices share passes them on to it. With
[Tailscale](https://tailscale.com), install it on both, sign in to the same account, and run this once:

```
tailscale serve --bg 47836
```

Anything else that gives the computer an HTTPS address only your devices can reach works too; a phone
needs HTTPS to install the app and use it offline. Don't put it on the open internet (Tailscale's
`funnel` would).

Open the address Settings shows on the device, type the code from **Add a device**, and add the page to
the home screen. Without a code a device gets nothing but the app itself. Each device has a secret of
its own, so one can be removed alone; `devices.json` in the app data holds only hashes of them.

- The **library** is kept whole on the device, and works away from the computer. Devices and the desktop
  window all sync with an exchange in the app data (`desktop/exchange.ts`), merging as with a repository.
- **Ebooks** are fetched when you ask for one; Settings can fetch the ones you're reading, or all of
  them. One added on the device goes into the computer's `books/` folder.
- **Saved copies** open from the computer, and those you've opened stay on the device. Your place in
  them doesn't sync.
- **Music** is downloaded, by the song, album or playlist, and then plays from the device. Nothing is
  streamed.
  Playlists, favourites and what you've heard are the same everywhere, and are changed only while the
  computer can be reached.

**On this device**, in Settings, lists the downloads that take up room, to clear. An ebook or an essay is
cleared only once the computer is found to have it, and your place, notes and quotes stay. The computer
itself has no such list: its files are the ones the others get.

The computer has to be awake. Where the apps are installed with `norns-kit/installer`, its updater goes on
sharing while Urdr is closed (`desktop/background.ts`), which Settings can turn off; anywhere else, Urdr has
to be open. What devices send meanwhile waits in the exchange until Urdr is opened. Only one of the two
shares at a time: Urdr asks for it as it opens, and the other stops (`desktop/place.ts`).

This is the only way to sync for now while it's on: turn it off to use a repository or a drive instead.

### Podcasts and recordings

Podcasts are feeds with a page of their own, under **Listen**: there, paste a show's site, its feed or
its Apple Podcasts link. Both pages suggest some to start from (`src/feeds/suggested.ts`). Episodes play in a bar that stays while you go elsewhere in the app, and each keeps the
place you reached (on this device; it doesn't sync). The episodes a show published more than two weeks
before you followed it count as read.

A transcript the show publishes with its times (WebVTT, SubRip or the Podcast Namespace's JSON) can be
followed while you listen, and clicking a word plays from there. In the desktop app, **Make a
transcript** writes one down on your own computer (`desktop/transcribe.py`, run by
[uv](https://docs.astral.sh/uv/), with Whisper large-v3). It needs uv, and the first time it downloads
a speech model of 3 GB. An NVIDIA graphics card makes it many
times faster. The transcript and the copy of the episode it was made from are in `episodes` in the
app's data folder until you remove them.

The desktop app keeps its speech models, this one and the one for Kokoro's voices, in a folder that the
Norn apps on a computer share (`%LOCALAPPDATA%\Norns\speech-models` on Windows), so each is downloaded
once. In a browser, the voices' model is kept by the browser.

**Save in Urdr** adds the episode, as three files in `resources`:

- `X.mp3`, the recording
- `X - transcript.md`, the text, which you can correct in any editor
- `X - transcript.md.words.json`, when each word is said:
  `{"v": 1, "exact": true, "parts": [{"audio": "X.mp3", "words": [[" Hello", 0.4, 0.7]]}]}`

Any resource with those files can be listened to in the reader. The words said are matched to the
words on the page, so the text may be corrected, or be a published one that differs a little.

### Reading lists

A **reading list** is a playlist for reading: books, essays and poems in the order to read them, in
sections if you like. **Next** is the first one you haven't read. A book finished in your library
counts as read; anything else you tick. The top of a list says how many of its books you own. **Arrange** moves things and sections about, and edits them.

A section can also show everything in a category, below what you chose for it: books in your library,
and essays, poems, talks and films that aren't library items. A new list can start with a section for
each category in a group. A category named `Water › Salt Water` is shown within `Water`.

A list can be for something you're going to write, and is then shown by how far along that is.
Articles kept under Writing in earlier versions become lists like this when Urdr opens.

Search the page to find anything by title, author or idea, or to see one kind of thing, such as poems.
Whatever no list leads to is under **On no list yet**. A title opens its page in Urdr, with what the
library has on it, the lists it's on and a link to the original website. **Read** opens a book or a
saved copy in the reader; **Online** opens the website of what has only a link.

Saved copies are files in the `resources` folder in the library folder, for the desktop app and the
devices it's shared with. They don't sync through a repository or a drive. PDF, Markdown and text copies open in the reader; other kinds open in your own program for them.
They aren't added to your books unless you save a quote or notes from one, which need a page to be kept
on.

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
src/features/            add, discover (a book's page), files, reader, quotes, feeds, listen (recordings and their words)
src/features/music/      the music pages and player (the folder itself is read by desktop/music.ts)
src/features/ambient/    the background sounds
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
