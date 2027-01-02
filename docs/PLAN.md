# Urdr Reader: Project Plan

Oct 10, 2026 · Matthew Cooper · Updated Nov 13, 2026 to match *The Norn Apps: Feature Boundaries*;
Nov 15, 2026: no social features, feeds fetched on the device

Urdr Reader is one of the three Norn apps. **Urdr is where you take things
in.** Verdandi Writer is where you write, and Skuldr Social is where you publish and talk
with people. Urdr is self-contained: it has no social features and needs no server of its
own. Your library, feeds and highlights live on your device.

## Library (Dec 23, 2026)

Fylgja's library moved into Urdr, in `src/fylgja/`, with Goodreads' personal features (progress,
dates read, reviews, series, goals, a year in books, import and export) and Git sync. Friends,
public reviews and recommendations stay out: Urdr has no social features. The README says how it
works.

## Status (Oct 10, 2026)

**Scaffolded.** Vite + React 19 + TypeScript + Tailwind v4, React Router, TanStack Query, Dexie.

- **Library:** 18 mythology and epic titles built by `npm run library`, with EPUB TOC
  parsing, PG boilerplate stripped, and long chapters split at the next TOC level, then at
  headings, then by size.
- **Reader:** scroll and paged modes (two-page spread on wide screens) that share a text
  anchor, plus a TOC drawer, scrubber, "back to where you were", themes, fonts, keyboard
  and swipe controls, wake lock, and a saved position.
- **Quotes:** select text in the reader to save a quote (highlighted in place), copy it
  with a citation. The Quotes page adds notes, per-book filters and Markdown export. Quotes can
  also be looked up on Wikiquote, and kept with an author, a book, or a line in a book here.
- **Feeds:** follow any RSS or Atom feed by pasting a site, feed address or Substack name
  (the feed is discovered). Sources and articles live in Dexie; feeds are fetched on the
  device and refreshed while the app is open, with ETag/Last-Modified. Articles open
  in-app with the reader's typography, in full when the feed carries the whole article
  (Substack does, apart from paywalled posts). Tags, filter rules and OPML import/export
  on `/feeds/manage`, plus following everything a Substack profile lists under Reads.
- **Podcasts (Dec 31):** followed as feeds, in a section of their own, played in the app, with transcripts to follow word
  by word: the show's own, or made on this computer in the desktop app. See Listening.
- **Hosting:** a Cloudflare Worker serves the app and library as static assets, with an
  `/proxy/*`: a feed-only relay for the web build, and Gutendex.

**What changed (Nov 15):** the Reading Room, the per-book conversation panel and
"share to Bluesky" are gone. Urdr has no social component. Substack stays as a feed
source, and Rhyza's feed engine moves in.

## Overview

Urdr is the one place to read anything long, with everything shown in-app and nothing
linking out to ad-filled pages. It grows from a Gutenberg reader into a general reader:

- **Books:** a curated Gutenberg library we pre-process and host, on-demand Gutenberg
  import, and your own EPUBs.
- **Reference:** Wikipedia articles, read in the same view as books.
- **Feeds:** RSS, Substack and news sites, taken over from rhyza, with full text shown
  in-app.

Around that: offline reading, text-to-speech, reading stats, and highlights you can send
to Verdandi.

- **For:** people who read classics, essays and newsletters and want one calm place to do it.
- **Stack:** React + Tailwind (Vite, TypeScript). The web app is the core; Electron wraps it
  for desktop and Capacitor for Android and iOS.

**Back-burner (not in this plan):** sacred-texts.com.

## Scope

| Urdr owns | Hands off to |
| --- | --- |
| Books (Gutenberg, EPUB), Wikipedia | |
| RSS, Substack and news feeds; OPML; tags and filter rules | |
| Full-text extraction (feed content, Readability fallback) | Skuldr may use it for link previews |
| Offline reading, text-to-speech, reading stats | |
| Highlights and notes | **Verdandi:** export as Markdown or a `verdandi://` link |
| Quick word lookup (definition only) | **Verdandi:** vocabulary and deeper dictionary work |

Rule of thumb: if it means *staying in a long piece of text*, it's here (or Verdandi's,
for writing). Nothing here involves other people.

## Goals and non-goals

**Goals**

1. Instant, offline-capable reading of books and articles, on web, desktop and phone.
   Self-contained: no accounts, and no server holding your data.
2. Every book has a clean table of contents and chapter structure.
3. Reading feels good in both **scroll** and **paginated** modes, and your place is kept
   when you switch between them.
4. Every article is read in-app at full text: from the feed when it carries the whole
   article, otherwise extracted from the page.
5. Clear attribution and license compliance for every source. The original is always one
   tap away, but it's never the default.

**Non-goals**

- Copyrighted books, DRM, store integrations.
- Any social component: posting, sharing, replies, following people, a social timeline,
  or posts about a book. Copy with a citation and Markdown export cover getting text out.
- Writing and editing, and vocabulary work beyond a quick definition. Those are Verdandi's.
- Closed platforms (Goodreads, Instagram, X): no usable public API for this.
- Scraping anything a platform's terms prohibit.

## Licensing and terms

This section is from Gutenberg's [permissions](https://www.gutenberg.org/policy/permission.html)
and [robot access](https://www.gutenberg.org/policy/robot_access.html) pages (checked Oct 10, 2026).
It's a summary, not legal advice. Re-check before launch.

**Rehosting Gutenberg books is allowed**, with these conditions:

- **Public domain (US).** Most Gutenberg books are public domain in the US. Non-commercial
  redistribution needs no permission, "with or without" the Project Gutenberg trademark.
- **Skip copyrighted items.** Some books are still under copyright (Gutendex flags these as
  `copyright: true`). Exclude them from the hosted library and from import.
- **Trademark and commercial use.** Commercial use that trades on the "Project Gutenberg"
  name owes royalties under their license. While Urdr is non-commercial this doesn't
  apply. If it ever makes money, strip the PG license and trademark text from the hosted
  files, but keep crediting Gutenberg as the source. Their permissions page says citing
  Gutenberg as the publication source is always OK.
- **Outside the US.** A book that's public domain in the US may not be elsewhere. Show a
  short notice in the About and license screens.
- **Downloading for the hosted library.** Gutenberg's site is for humans, and automated
  access can get your IP blocked. To build the library, use the public-domain **offline
  catalog** (RDF/CSV) for metadata, and either a **private mirror** or the documented
  `wget` harvest with a 2-second wait for files. Never crawl gutenberg.org pages.
- **Keeping books current.** Gutenberg fixes books over time, so re-sync the hosted
  library periodically.

**Citation on every book:** "Source: Project Gutenberg eBook #1342, https://www.gutenberg.org/ebooks/1342".
Add the release date and the date we processed it. The book detail page also links to the
original and its license.

**Articles and Wikipedia:** extracted article text is for the reader's own device. Cache it
per user, never republish it from our servers, and always show the source and a link to
the original. Wikipedia text is CC BY-SA: credit Wikipedia and link to the article and its
history.

## Book pipeline

### 1. Hosted library (pre-processed)

An offline Node script (`scripts/build-library`) turns Gutenberg files into a static,
reader-ready format:

```
catalog (RDF/CSV) → select titles → fetch EPUB (from mirror / polite harvest)
  → strip PG boilerplate (keep license text separately) → split chapters
  → build TOC → sanitize HTML → extract metadata + cover
  → write  /books/{id}/manifest.json  +  /books/{id}/ch-{n}.html
  → write  /catalog.json  (search index for the hosted set)
```

- **Hosting:** static files on Cloudflare R2/Pages (or any CDN). No server logic, and no
  CORS problem because we serve them ourselves.
- **Start small:** about 200 to 500 titles (Gutenberg top downloads, plus collections like
  mythology, folklore and epic poetry), then grow.
- **Format preference:** EPUB first, because its `nav.xhtml`/`toc.ncx` gives a real TOC.
  HTML is the fallback, with the TOC built from `<h2>`/`<h3>`. Plain text is the last
  resort and uses heuristics (see below).
- **Human-in-the-loop:** the build writes a report of books whose TOC looks suspicious
  (for example 1 chapter, 300 chapters, or empty titles), so they can be fixed by hand with
  a small per-book override file.

### 2. On-demand import (everything else)

For books not in the hosted set, the app searches [Gutendex](https://gutendex.com) and imports
a single title when the user opens it. This uses the same parsing code, run in a Web Worker
in the browser.

- Gutenberg files don't send CORS headers, so this path needs a small **proxy**: a
  Cloudflare Worker that only allows gutenberg.org and gutendex.com, caches responses,
  and is rate-limited. It must not be an open proxy.
- One fetch per user import, cached on the device. No prefetching.

### 3. Your own EPUBs

Open an EPUB file from the device. It goes through the same parser and is
stored locally (never uploaded), with the same manifest shape. DRM-protected files are
refused with a clear message.

Built (web): `src/books/local.ts`. The Library page takes EPUBs from a file picker or by
drag and drop. Each is hashed (`epub-<sha256 prefix>`, so a second import finds the first),
checked for DRM (Adobe `rights.xml`, Apple `sinf.xml`, Readium LCP, or any encryption beyond
font obfuscation), parsed, and stored in IndexedDB: manifest in `localBooks`; chapters,
images, cover and the original file in `bookFiles`. `useManifest`/`useChapterHtml` read these
for `epub-` ids, and images and covers become object URLs. The library can be searched,
filtered (reading, not started, finished, your EPUBs) and sorted; imported books can be
downloaded again or deleted (quotes are kept). The app asks for persistent storage on the
first import. Parsing runs on the main thread for now, because the parser needs a DOMParser,
which workers lack. Moving it to a worker means a DOM-free XML parser.

### 3b. Your own PDFs

PDFs differ too much for one treatment: novels reflow well, while magazines, textbooks and
scans only make sense as printed. So a PDF gets both views, chosen per book.

Built (web), page view: `src/books/pdf.ts` and `src/features/pdf/PdfReader.tsx`. pdf.js is
loaded only when a PDF is opened or imported and parses in its own worker. Import keeps the
original file plus a manifest with the page count, each page's size (so pages are laid out
before they're drawn), the PDF's bookmarks as the TOC (page-indexed), and a cover drawn
from page 1. Title and author come from the PDF's metadata only when it looks deliberate,
else from the file name ("Author - Title"); either can be edited on the book page.
Password-protected PDFs are refused. The reader draws only the pages near the screen,
zooms from 50% to 300% while keeping your place, jumps by page number or bookmark, and saves
the page as the reading position. Pages are light or dark as the app is, and a button switches
them the other way (`src/features/pdf/dark.ts`): dark pages are inverted, scans and diagrams
with them, while photographs keep their colours.

Text on the pages can be selected, and pages read aloud (`src/features/pdf/usePdfText.ts`).
pdf.js lays invisible text over each page near the screen. `documentText.ts` tidies the whole
document's text with the reflow view's layout analysis, and keeps where each character is on the
pages: speech goes over line and page breaks without running heads or footers, marks the
sentence and word on the page, and starts at the top of the screen or at a selection. Quotes
saved from a page have their place in the reflow view, where they open. Known limits: footnotes
are read where they stand, and scans without a text layer have nothing to select or read.

Built (web), reflow view: `src/books/pdfText.ts` (layout analysis), `src/books/pdfReflow.ts`
(chapters and storage) and `src/books/ligatures.ts`. "Show as text" in the page view builds it
once, in about a second for a novel, and stores it beside the PDF; the book then opens in
whichever view was used last, and each view's button switches back at the same place
(positions convert through a page-to-block map). Layout analysis groups text into lines,
finds a two-column gutter, drops running heads and page numbers, mends hyphenated words and
paragraphs split across pages, and tells headings (by size) and verse (ragged, unpunctuated
line ends) from prose. Chapters split at the bookmarks (at a level that gives sensibly sized
chapters, so Dante's 100 cantos rather than its 3 parts), else at large headings, else by
length; near-empty chapters fold into the next. Ligatures that fonts map to placeholder
characters are restored from the document's own vocabulary. Scans without a text layer get
a notice instead. Known limits: images are left out, line numbers in verse stay in the text,
and multi-column magazine layouts come out readable but rough.

Next for PDFs: search in the page view; OCR for scans is out of scope for now.

DRM: Urdr refuses Adobe ADEPT, Apple FairPlay and Readium LCP books and won't remove DRM
(circumvention is unlawful in the US even for owned books, and app stores reject it).
Supporting them legitimately means licensing Adobe RMSDK or a Readium LCP implementation,
both closed and incompatible with the GPL as things stand.

### 3c. Markdown and text files

Built (web): `src/books/textBook.ts`. Both become blocks (headings and body), then chapters
split at the shallowest heading level that repeats; an article's many short sections are
grouped into chapters of about 2,000 words, while the contents keep every heading as a link.
Markdown goes through `marked` (front matter gives title, author and language; a lone `#`
heading is the title; images and links to files beside it are dropped, web ones kept). Plain
text loses Project Gutenberg's header and licence (keeping its Title, Author and Language),
joins hard-wrapped lines into paragraphs, keeps verse line breaks, and finds headings:
"Chapter …" lines, numbered outlines ("2.", "a.", "iv."), and short lines standing alone,
but not runs of them, which are lists such as a table of contents. Files that aren't UTF-8
are read as Windows-1252.

### 4. Wikipedia

Look up an article by title and read it in the book view: sections become the TOC, and
position, highlights and offline saving work the same way. Use the Wikimedia REST API
(it sends CORS headers, so no proxy is needed).

### Shared data shape

```ts
type BookManifest = {
  id: string;                 // "pg1342", "epub-<hash>", "wp-<title>"
  title: string;
  authors: { name: string; birth?: number; death?: number }[];
  language: string;
  subjects: string[];
  coverUrl?: string;
  source: { name: 'Project Gutenberg' | 'EPUB' | 'Wikipedia'; ebookNo?: number; url?: string; released?: string; processed: string };
  toc: TocEntry[];
  chapters: { index: number; title: string; file: string; words: number }[];
  totalWords: number;
};

type TocEntry = { title: string; level: number; chapterIndex: number; anchor?: string };
```

### Plain-text TOC heuristics (fallback)

- Headings like `CHAPTER IV`, `BOOK II`, `CANTO`, `ACT`, `STAVE`, and short all-caps lines
  surrounded by blank lines.
- Parse Gutenberg's own "CONTENTS" block when there is one, and match each entry to a later
  heading.
- If nothing is found, split into roughly 5,000-word parts so the TOC and progress still work.

## Feeds and articles

Taken over from rhyza, which built and tested this server-side.

### What moves from rhyza

- Sources: RSS/Atom (Substack, blogs, news sites), feed auto-discovery, and the
  directory search (bundled verified feeds plus typeahead).
- OPML import and export.
- Tags per source, tag views, and filter rules (contains / does not contain by field,
  scoped to all, a tag, or a source).
- Timeline, grid and magazine layouts.
- The feed worker with ETag/Last-Modified caching, and the SSRF-safe fetch layer.

Not moving: Bluesky accounts and feeds as sources, and YouTube (no video integration;
decided Nov 15).

### Where fetching runs: on the device

Decided Nov 15. Rhyza's worker is a Node process over Postgres; Urdr doesn't take that
part. Subscriptions, tags, filter rules and items live in Dexie on the device, and the app
fetches feeds itself while it's open (on open, on refresh, and on a timer).

- **Desktop and mobile:** Electron's main process and Capacitor's native HTTP aren't bound
  by CORS, so they fetch feeds and article pages directly. No server at all.
- **Web:** browsers block reading most feeds cross-origin, so the web build goes through
  a stateless relay: the existing Cloudflare Worker in production, the Vite dev server
  locally. It stores nothing, only fetches and caches briefly. It stays narrow: http(s)
  only, no private or local addresses, size and time limits (port rhyza's SSRF-safe fetch).
- One `fetchText(url)` function picks direct or relay, so the feed code doesn't care
  which platform it runs on.
- ETag/Last-Modified caching moves to the client: store them per source in Dexie.

### Full text

1. **From the feed:** use `content:encoded` (RSS) or `content` (Atom) when it holds the whole
   article. Treat it as full text when it's well past the summary length and doesn't end in
   a "read more" link.
2. **Readability fallback:** otherwise fetch the page through the Worker and extract the
   article with Mozilla's Readability, as Firefox's reader view does. Sanitize the result.

Feed images load directly. An optional image relay on the web can come later if hiding
readers' IPs from sources matters.

## Reading experience

This is the heart of the app. It applies to books, Wikipedia articles and feed articles alike.

### Two modes, one position

- **Scroll mode:** continuous vertical reading within a chapter, which flows on to the next
  chapter at the end.
- **Paginated mode:** CSS multi-column layout, one column per screen width. Turn pages with
  tap or click zones (left and right thirds), swipe, ←/→, PageUp/PageDown or Space. An
  optional two-page spread on wide screens.
- **Position model:** position is stored as `chapterIndex` plus a **text anchor**: a block
  index and character offset, not pixels or page numbers. On a mode switch, font change or
  window resize, the reader re-finds that anchor, so you never lose your place.

### Navigation

- **TOC drawer:** nested entries, current chapter highlighted, read and unread state.
- **Progress:** book %, chapter %, and "about 12 min left in chapter" based on word count
  and the reader's measured pace.
- **Scrubber:** a bottom slider to jump anywhere in the book, previewing the chapter title.
- **Back stack:** after jumping via the TOC, search or a link, a "← back to where you were"
  chip appears.
- **Bookmark:** one to a book, and what says the book is being read: opening it doesn't. It's put in
  and moved by hand (the button, or `b`), or by itself after three minutes' reading, and then goes
  along. In a book that has one, a look elsewhere of under a minute leaves it where it is. It gives
  the progress, the order of "Recently read" and where the book opens, and syncs. Taking it out takes
  back that the book is being read.
- **In-book search:** results grouped by chapter, with context snippets.

### Typography and comfort

- **Fonts:** self-hosted serif and sans options (e.g. Literata, EB Garamond, Atkinson
  Hyperlegible).
- **Layout settings:** font size, line height, margins and max line width.
- **Text alignment:** justify or left, with `hyphens: auto` and the `lang` attribute set
  from the book's language.
- **Themes:** light and dark, each in six palettes (Urdr, Parchment, Slate,
  Mono, Ink, Blazon) shared by name with Verdandi and Skuldr. These are CSS variables, so
  user settings don't fight Tailwind.
- **Focus:** a text opens on a page of the app, scrolling, with the app's header and footer. The
  Focus button opens the reader view, which has the window to itself, hides its bars and can turn
  pages; tap the center to show them, `Esc` to leave. Poems have no reader view.
- **Screen and motion:** Screen Wake Lock while reading, and `prefers-reduced-motion`
  respected for page-turn animation.
- **Book content:** footnotes open as popovers instead of jumping, and images and poetry
  line breaks are preserved.

### Listening

Text-to-speech for any chapter or article, following along with a highlight and keeping
the reading position. The Web Speech API on web and desktop; a native TTS plugin on mobile
so audio keeps playing with the screen off.

Built (web): `src/features/tts/`. Each top-level block is split into sentence-sized pieces
(Intl.Segmenter; short sentences joined, long ones split under 280 characters) with the same
block/offset anchors as positions and quotes. One utterance per piece, so pause means
stop-and-remember, which works on every engine. The sentence is painted with the CSS Custom
Highlight API, the page follows it, the reader continues into the next chapter, and speed
and voice are saved in reader settings. Media Session handles lock-screen and headset keys.

Recordings (Dec 31): `src/features/listen/`. One player for episodes and for resources with a
recording. Words said (`timings.ts`) are matched to the words on the page (`align.ts`): runs of
four words that occur once in both, in the longest order that agrees, then the gaps between them.
That stands corrections, speakers' names and a page holding only one chapter. Shows' own times are
for lines, so only the sentence is marked; ones made here mark each word. Those play from the copy
they were made from, because shows change the advertisements between downloads.

### Quick lookup

Select or long-press a word for a short definition popover. It's a definition only; a
"More in Verdandi" link opens the word there for etymology, thesaurus and vocabulary.

### Annotations

- Highlights in a few colors, plus notes, anchored to text so they survive reflow.
  The current Quotes feature becomes this.
- A "My highlights" view per book and per article.
- **Export to Verdandi:** Markdown, or a `verdandi://` deep link that lands each highlight
  in a section's notes block with a source link (format below).
- **Copy with citation:** already there for quotes.

### Reading stats

Time spent, words or pages read, and streaks, per book and overall. Stored locally.

### Performance and offline

- Load chapter by chapter. Only the current chapter and its neighbors are in the DOM.
- Parse imports in a Web Worker.
- **Web:** a service worker plus IndexedDB keeps saved books and articles readable with no
  connection.
- **Mobile:** native storage (Capacitor Filesystem or SQLite), because iOS can clear browser
  storage.

## Handoffs

| From | To | What moves | How |
| --- | --- | --- | --- |
| Urdr | Verdandi | Highlights, notes, quotes with source | Markdown export or a `verdandi://` deep link |
| Skuldr | Urdr | A link someone posted | Opens in Urdr's full-text view (Skuldr's side; Urdr just accepts the link) |

**Highlight export format** (to agree with Verdandi):

```markdown
> The quoted text.

— *Book or article title*, Author · [source](https://…) · chapter or section
Your note, if any.
```

## Feature list

| Tier | Feature | Notes |
| --- | --- | --- |
| Done | Hosted curated library, scroll and paged modes, TOC, settings | |
| Done | Quotes with notes, filters and Markdown export | Becomes highlights |
| Done | Feed engine core, on the device | RSS/Atom/RDF, discovery, Dexie storage, unread state |
| Done | Read feed articles in-app | Full text from the feed; excerpt-only feeds say so |
| Done | Tags, filter rules, OPML import/export | Manage page at `/feeds/manage` |
| Done | Follow a Substack profile's Reads | Public profile, no sign-in; undocumented endpoint, may change |
| Done | PDF page view | pdf.js, lazy pages, bookmarks, zoom, dark pages, selection, read-aloud |
| Done | PDF reflow view | Layout analysis, per-book choice, read-aloud and quotes for PDFs |
| Done | Your own EPUB library | Import, DRM refusal, search/filter/sort, download, delete |
| Done | Markdown and text import | Chapters from headings; Gutenberg .txt cleaned up |
| Done | Text-to-speech for chapters and articles | Web Speech API; native plugin on mobile later |
| Done | Podcasts, and recordings followed word by word | Transcripts are made in the desktop app only |
| Next | Grid and magazine layouts | |
| Next | Readability fallback for excerpt-only feeds | Needs a page relay on the web build |
| v1 | Offline reading | Service worker + IndexedDB; native storage on mobile |
| v1 | Reading stats | |
| v1 | Highlights export to Verdandi | Format above |
| v1 | Wikipedia articles | Wikimedia REST API |
| v1 | On-demand Gutenberg import | Gutendex + Worker proxy |
| v1 | In-book search | |
| v1 | Quick word lookup | Definition only |
| Later | Open links from Skuldr in the article view | Takes a URL; see Handoffs |
| Later | Sync across devices | Optional; see open questions |
| Later | LibriVox audiobook pairing | |
| Later | Import music from Spotify | Saved albums, artists, playlists and listening history. Compare the account's data export with the API, and check the API's terms |
| Later | Import a Bandcamp collection | Purchases and wishlist. Albums are added one at a time now; robots.txt rules out `/api/`, so find an allowed way first |
| Later | Import books from StoryGraph | From its CSV export, with its columns filled in by themselves; any CSV already comes in with columns matched by hand |
| Later | Goodreads import: go over it again | Its export file already comes in; see what's missing |
| Later | Listening stats page | Plays and time listened are recorded since Dec 25, 2026 (`listening.jsonl`); still to show: totals by day, month and year, preferred genres, top artists, albums and songs |

## Platforms

| Platform | Shape | Notes |
| --- | --- | --- |
| Web | The Vite app on Cloudflare Workers | Already shipping |
| Desktop | Electron wrapper | Library and positions stay local |
| Mobile | Capacitor for Android and iOS | Offline reading and text-to-speech matter most here |

Only the web build needs the Worker relay. Desktop and mobile fetch directly.

The desktop app runs from source (Dec 24). Installers: [PLATFORMS.md](PLATFORMS.md).

## App structure

```
scripts/
  build-library/      catalog.ts, fetch.ts, epub.ts, html.ts, text.ts, toc.ts, report.ts
src/
  books/              hosted.ts, gutendex.ts, epubImport.ts, wikipedia.ts, parse/ (shared with scripts)
  feeds/              parse, engine (sources, refresh), article cleanup, filters, opml; next fulltext
  db/                 dexie.ts (library, progress, highlights, feeds, items, stats, settings)
  features/
    discover/         browse, search, book detail
    library/          shelf, continue reading
    reader/           Reader, ScrollView, PagedView, TocDrawer, Settings, Scrubber, position.ts, tts
    feeds/            timeline, grid, magazine, source manager
    highlights/       highlights view, export
    stats/            reading stats
  ui/                 shared Tailwind components
worker/               Cloudflare Worker (assets, plus a stateless fetch relay for the web build)
```

- **Routing:** React Router, with `/`, `/book/:id`, `/read/:id/:chapter`, `/library`,
  `/feeds` and `/highlights`.
- **State:** TanStack Query for remote data, and Dexie live queries for local data.
- **Shared parser:** `src/books/parse` is plain TS used by both the build script (Node) and
  the import worker (browser).

## Milestones

1. **Scaffold** ✅
2. **Library builder** ✅ (18 titles)
3. **Reader (scroll)** ✅
4. **Reader (paginated)** ✅
5. **Discover and library:** hosted catalog, search, shelf, offline. Scale the library up
   to a few hundred titles.
6. **Feed engine:** on the device, with the Worker as the web build's feed relay. Core,
   in-app reading, tags, filters and OPML done (Nov 15); layouts next.
7. **Full text:** feed content detection ✅, then the Readability fallback.
8. **Reading features:** highlights (from Quotes) with Verdandi export, EPUB import,
   offline, text-to-speech, reading stats.
9. **Wikipedia** and **on-demand Gutenberg import**.
10. **Platforms:** Electron and Capacitor shells.

## Risks and open questions

**Risks**

- **Paginated layout edge cases:** images, poetry and long tables in CSS columns. Budget
  real time for this.
- **TOC quality:** EPUB-first plus manual overrides keeps it manageable for the hosted set.
- **Readability quality:** some sites extract badly or block fetches. Always offer
  "open original".
- **Platform terms change:** each source sits behind its own adapter. Re-check terms
  before launch.

**Open questions**

- [ ] Which titles and collections go in the first hosted batch?
- [x] Feed fetching: on the device, with a stateless relay for the web build only (Nov 15).
- [x] Sync across devices: through the user's own Git repository, for the library (Dec 23). Before that: a file in the user's own cloud storage, or something
      else that needs no Urdr server? (An AT Protocol PDS is ruled out: it's public.)
- [ ] Which feeds should be seeded as defaults?
- [ ] Will Urdr ever be commercial? This affects how the PG trademark text is handled.
