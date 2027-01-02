import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, FolderOpen, Image, ListPlus, Play, RefreshCw, Shuffle, X } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { hasComputer } from '../../fylgja/storage/computer.ts'
import { inDesktopApp } from '../../fylgja/storage/folderFileStore.ts'
import { Cover } from '../../fylgja/ui/Cover.tsx'
import { fieldClass } from '../../fylgja/ui/controls.tsx'
import { musicView } from '../../ui/sections.ts'
import { ErrorNote, Spinner } from '../../ui/AppShell.tsx'
import { AlbumLinks } from './AlbumLinks.tsx'
import { ArtistGenres, Artists, genreUrl } from './Artists.tsx'
import { BandcampView } from './BandcampView.tsx'
import { byArtist as groupByArtist } from './byArtist.ts'
import {
  allListens,
  allTracks,
  chooseFolder,
  findCovers,
  clock,
  fold,
  musicStatus,
  searchTracks,
  sortTracks,
  startScan,
  toAlbums,
  topFolders,
  type TrackSort,
} from './collection.ts'
import { coversFound } from './coverVersion.ts'
import { albumGenres, artistGenres, byGenre, isMetalGenre, isNobody } from './genres.ts'
import { AlbumButton, DownloadAlbum, DownloadStatus } from './DownloadAlbum.tsx'
import { canDownload, useDownloads, whereIs } from './downloads.ts'
import { hideGenre, useHiddenGenres } from './hidden.ts'
import { listeningTotals } from './listening.ts'
import { isMetal } from './links.ts'
import { has, LikeAlbum, LikeArtist, useKept } from './marks.tsx'
import { mergeAlbums, nameKey, type Entry } from './merge.ts'
import { lastPlayed, mixed, recentFirst } from './order.ts'
import { Art } from './NowPlaying.tsx'
import { player, usePlayer } from './player.ts'
import { PlayOnBandcamp } from './PlayOnBandcamp.tsx'
import { deletePlaylist, removeFromPlaylist, renamePlaylist, useSaved } from './saved.ts'
import { AddDialog, TrackList } from './TrackList.tsx'
import type { MusicStatus, Track } from './types.ts'

/** The parts of the collection that can be shown alone, besides those with a tag. */
const LIKED = 'liked'
const HERE = 'here'
const MISSING = 'missing'
/** On a phone or tablet: whether the music that's only on the computer is listed too. */
const ALL = 'urdr.music-all'

/** Songs added since last time are looked for once each time the app is opened. */
let lookedThisTime = false

export function MusicPage() {
  if (!hasComputer())
    return (
      <p className="mx-auto max-w-xl px-4 py-24 text-center text-muted">
        Music is in the desktop app, and on devices it’s shared with: a web page can’t read your
        music folder.
      </p>
    )
  return <Music />
}

function Music() {
  const queryClient = useQueryClient()
  const status = useQuery({
    queryKey: ['music-status'],
    queryFn: musicStatus,
    staleTime: 0,
    refetchInterval: (q) =>
      q.state.data?.scanning ? 500 : q.state.data?.covers.looking ? 2000 : false,
  })
  const { data } = status
  const scanning = data?.scanning ?? false
  const tracks = useQuery({
    queryKey: ['music-tracks'],
    queryFn: allTracks,
    staleTime: Infinity,
    enabled: data?.known === true,
  })

  const act = async (what: () => Promise<MusicStatus>) => {
    lookedThisTime = true
    queryClient.setQueryData(['music-status'], await what())
  }

  useEffect(() => {
    // The first time too: it only reads, and another folder can be chosen at any point.
    // The computer does it for its other devices.
    if (!inDesktopApp() || !data?.exists || lookedThisTime) return
    lookedThisTime = true
    void startScan().then((s) => queryClient.setQueryData(['music-status'], s))
  }, [data, queryClient])

  // The songs are read again whenever a scan has ended.
  useEffect(() => {
    if (!scanning) void queryClient.invalidateQueries({ queryKey: ['music-tracks'] })
  }, [scanning, queryClient])

  useEffect(() => {
    if (data) coversFound(data.covers.found, data.covers.looking)
  }, [data])

  if (status.error) return <ErrorNote error={status.error} />
  if (!data) return <Spinner />
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-8">
      <Collection
        // Songs found before are still listed when the folder is gone, but can't be played.
        tracks={data.exists ? (tracks.data ?? NONE) : NONE}
        status={data}
        loading={data.known && tracks.isLoading}
        onScan={() => void act(startScan)}
        onChoose={() => void act(chooseFolder)}
        onFindCovers={() => void act(findCovers)}
      />
    </div>
  )
}

const NONE: Track[] = []

function Collection({
  tracks: every,
  status,
  loading,
  onScan,
  onChoose,
  onFindCovers,
}: {
  tracks: Track[]
  status: MusicStatus
  loading: boolean
  onScan: () => void
  onChoose: () => void
  onFindCovers: () => void
}) {
  const [params, setParams] = useSearchParams()
  const view = musicView(params)
  const folder = params.get('in') ?? ''
  const query = useDeferredValue(params.get('q') ?? '')
  const albumKey = params.get('album')
  const artist = params.get('artist')
  const { notice, failed } = usePlayer()
  const { error } = useSaved()
  const { kept: downloaded } = useDownloads()
  const [all, setAll] = useState(() => localStorage.getItem(ALL) === '1')
  // With nothing here yet, everything is listed, and still is as the first songs arrive.
  if (!all && downloaded?.size === 0) setAll(true)
  const onlyHere = canDownload() && !all

  /** Changes part of the address; opening something is a step Back can undo, typing isn't. */
  const go = (changes: Record<string, string | null>, replace = false) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        for (const [k, v] of Object.entries(changes)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        return next
      },
      { replace, preventScrollReset: replace },
    )

  const folders = useMemo(() => topFolders(every), [every])
  const show = params.get('show') ?? ''
  const tracks = useMemo(
    () =>
      searchTracks(
        every.filter(
          (t) => t.path.startsWith(folder) && (!onlyHere || (downloaded?.has(t.path) ?? false)),
        ),
        query,
      ),
    [every, folder, query, onlyHere, downloaded],
  )
  const kept = useKept()
  const byArtists = params.get('by') === 'artist'
  /** In the address, so that coming back from an album shows the same assortment. */
  const mix = params.get('mix')
  /** Everything in the folder and the library, before any narrowing. */
  const merged = useMemo(() => mergeAlbums(toAlbums(every), kept.albums), [every, kept.albums])
  const chosenGenres = useMemo(
    () => new Map([...kept.artists].map(([key, a]) => [key, a.genres])),
    [kept.artists],
  )
  const genres = useMemo(() => albumGenres(merged, chosenGenres), [merged, chosenGenres])
  const byArtist = useMemo(() => artistGenres(merged, genres), [merged, genres])
  const metal = (name: string) => {
    const theirs = chosenGenres.get(nameKey(name))
    return theirs?.length ? theirs.some(isMetalGenre) : playsMetal(merged, name)
  }
  const hiddenGenres = useHiddenGenres()
  const albums = useMemo(() => {
    const found = new Set(tracks)
    const words = fold(query).split(/\s+/).filter(Boolean)
    const wanted = (a: Entry) =>
      show === LIKED
        ? a.kept?.liked || kept.artists.get(nameKey(a.artist))?.liked
        : show === HERE
          ? a.tracks.length > 0
          : show === MISSING
            ? !a.tracks.length
            : !show ||
              has(a.kept?.tags, show) ||
              has(kept.artists.get(nameKey(a.artist))?.marks, show)
    return merged.flatMap((a) => {
      if (!wanted(a) || hiddenGenres.includes(genres.get(a.key) ?? '')) return []
      if (!a.tracks.length) {
        if (onlyHere) return []
        const text = fold(`${a.title} ${a.artist} ${a.kept?.tags.join(' ')}`)
        return !folder && words.every((w) => text.includes(w)) ? [a] : []
      }
      const some = a.tracks.filter((t) => found.has(t))
      return some.length ? [{ ...a, tracks: some }] : []
    })
  }, [merged, tracks, query, folder, show, kept.artists, genres, hiddenGenres, onlyHere])
  const songs = useMemo(
    () => (show || hiddenGenres.length ? albums.flatMap((a) => a.tracks) : tracks),
    [show, hiddenGenres, albums, tracks],
  )
  /** The folder is gone, such as a drive that isn't plugged in, but the library has albums. */
  const albumsOnly =
    !status.exists && kept.albums.length > 0 && (view === 'albums' || view === 'artists')
  // An album is shown whole, even when only some of its songs match the search.
  const album = albumKey
    ? merged.find((a) => a.key === albumKey || `item:${a.kept?.id}` === albumKey)
    : undefined
  /** Artists marked as a whole, of whom there may be no album at all. */
  const alone = folder
    ? []
    : [...kept.artists.values()]
        .filter(
          (a) =>
            !onlyHere &&
            (!show || (show === LIKED ? a.liked : show === MISSING || has(a.marks, show))) &&
            fold(a.name).includes(fold(query).trim()) &&
            !merged.some((m) => nameKey(m.artist) === nameKey(a.name)),
        )
        .map((a) => a.name)

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {canDownload() &&
          Boolean(downloaded?.size) &&
          view !== 'bandcamp' &&
          view !== 'playlists' && (
            <div role="group" aria-label="Music to show" className="flex gap-1 text-sm">
              {[
                { value: false, label: 'On this device' },
                { value: true, label: 'All music' },
              ].map(({ value, label }) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={all === value}
                  onClick={() => {
                    localStorage.setItem(ALL, value ? '1' : '0')
                    setAll(value)
                  }}
                  className={`rounded-full px-3 py-1 ${all === value ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        <div className="ml-auto flex flex-1 items-center justify-end gap-2 max-sm:basis-full max-sm:flex-wrap">
          <input
            type="search"
            value={params.get('q') ?? ''}
            onChange={(e) => go({ q: e.target.value, album: null, artist: null }, true)}
            aria-label="Search your music"
            placeholder="Search your music"
            className={`${fieldClass} w-full max-w-64 max-sm:max-w-none`}
          />
          {view !== 'bandcamp' && view !== 'playlists' && (
            <select
              value={show}
              onChange={(e) => go({ show: e.target.value, album: null, artist: null }, true)}
              aria-label="Show"
              className={`${fieldClass} max-w-44 max-sm:max-w-none max-sm:min-w-0 max-sm:flex-1`}
            >
              <option value="">Everything</option>
              <option value={LIKED}>Liked</option>
              {kept.marks.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
              <option value={HERE}>In your folder</option>
              <option value={MISSING}>Not in your folder</option>
            </select>
          )}
          {folders.length > 1 && view !== 'bandcamp' && view !== 'playlists' && (
            <select
              value={folder}
              onChange={(e) => go({ in: e.target.value, album: null, artist: null }, true)}
              aria-label="Folder"
              className={`${fieldClass} max-w-44 max-sm:max-w-none max-sm:min-w-0 max-sm:flex-1`}
            >
              <option value="">All folders</option>
              {folders.map((f) => (
                <option key={f} value={f}>
                  {f.split('/').at(-2)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {status.scanning && (
        <p role="status" className="mt-4 text-sm text-muted">
          Looking for music…{' '}
          {status.total > 0 &&
            `${status.done.toLocaleString()} of ${status.total.toLocaleString()} songs`}
        </p>
      )}
      <DownloadStatus />
      {(status.error || error) && (
        <p role="alert" className="mt-4 rounded-md border border-border p-3 text-sm">
          {status.error ?? error}
        </p>
      )}
      {notice && (
        <p
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-border p-3 text-sm"
        >
          <span className="flex-1">{notice}</span>
          {failed?.album && (
            <PlayOnBandcamp
              key={failed.path}
              title={failed.album}
              artist={failed.albumArtist || failed.artist}
              kept={mergeAlbums(toAlbums([failed]), kept.albums).find((a) => a.tracks.length)?.kept}
            />
          )}
          <button type="button" onClick={() => player.dismissNotice()} aria-label="Dismiss">
            <X className="size-4" aria-hidden />
          </button>
        </p>
      )}

      {!status.exists && albumsOnly && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-border p-3 text-sm">
          <span className="flex-1">
            There’s no folder at {status.folder}. Albums in your catalogue can be played on
            Bandcamp.
          </span>
          {inDesktopApp() && (
            <button type="button" onClick={onChoose} className="underline">
              Choose where your music is
            </button>
          )}
        </div>
      )}

      <div className="mt-6">
        {view === 'bandcamp' ? (
          <BandcampView query={query} onAdded={() => go({ q: null }, true)} />
        ) : !albumsOnly && (!status.known || !status.exists) ? (
          !status.scanning &&
          (inDesktopApp() ? (
            <Welcome status={status} onScan={onScan} onChoose={onChoose} />
          ) : (
            <p className="py-12 text-center text-sm text-muted">
              Your computer has no music to share yet. Choose the folder in Urdr there.
            </p>
          ))
        ) : loading || (canDownload() && !downloaded) ? (
          <Spinner />
        ) : view === 'playlists' ? (
          <Playlists
            tracks={every}
            query={query}
            chosen={params.get('playlist')}
            onChoose={(playlist) => go({ playlist })}
          />
        ) : album ? (
          <AlbumPage
            key={album.key}
            album={album}
            metal={metal(album.artist)}
            genre={genres.get(album.key)}
            onBack={() => go({ album: null })}
            artistUrl={
              isNobody(album.artist)
                ? undefined
                : `?${new URLSearchParams({ view: 'artists', artist: album.artist })}`
            }
          />
        ) : view === 'songs' ? (
          <Songs tracks={songs} sort={params.get('sort')} onSort={(sort) => go({ sort }, true)} />
        ) : view === 'artists' && !artist ? (
          <>
            {params.get('genre') && (
              <Back
                label="All artists"
                title={params.get('genre')!}
                onBack={() => go({ genre: null })}
              />
            )}
            <Artists
              albums={albums}
              alone={alone}
              kept={kept}
              genres={byArtist}
              genre={params.get('genre')}
              onGenre={(genre) => go({ genre })}
              onChoose={(name) => go({ artist: name })}
            />
          </>
        ) : (
          <>
            {view === 'artists' && (
              <div className="mb-6">
                <Back label="All artists" onBack={() => go({ artist: null })} title={artist!} />
                <div className="flex flex-wrap items-center gap-4">
                  <LikeArtist
                    key={artist}
                    name={artist!}
                    liked={kept.artists.get(nameKey(artist!))?.liked}
                  />
                  <AlbumLinks artist={artist!} metal={metal(artist!)} />
                </div>
                {!isNobody(artist!) && (
                  <div className="mt-4">
                    <ArtistGenres
                      key={artist}
                      name={artist!}
                      kept={kept}
                      from={byArtist.get(nameKey(artist!))}
                    />
                  </div>
                )}
              </div>
            )}
            {view === 'artists' ? (
              <AlbumGrid
                albums={albums.filter((a) => nameKey(a.artist) === nameKey(artist!))}
                onOpen={(key) => go({ album: key })}
              />
            ) : (
              <>
                <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                  {!params.get('genre') && (
                    <div role="group" aria-label="Group albums by" className="flex gap-1 text-sm">
                      {[
                        { by: null, label: 'By genre' },
                        { by: 'artist', label: 'By artist' },
                      ].map(({ by, label }) => {
                        const on = byArtists === (by === 'artist')
                        return (
                          <button
                            key={label}
                            type="button"
                            aria-pressed={on}
                            onClick={() => go({ by })}
                            className={`rounded-full px-3 py-1 ${on ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}`}
                          >
                            {label}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {(params.get('genre') || !byArtists) && (
                    <div
                      role="group"
                      aria-label="Order of the albums"
                      className="ml-auto flex gap-1 text-sm"
                    >
                      <button
                        type="button"
                        aria-pressed={!mix}
                        onClick={() => go({ mix: null }, true)}
                        className={`rounded-full px-3 py-1 ${mix ? 'text-muted hover:text-fg' : 'bg-surface-2 text-fg'}`}
                      >
                        Recently played
                      </button>
                      <button
                        type="button"
                        aria-pressed={Boolean(mix)}
                        onClick={() =>
                          go({ mix: String(Math.floor(Math.random() * 1e9) + 1) }, true)
                        }
                        title="Shows a random assortment; again for another"
                        className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${mix ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}`}
                      >
                        <Shuffle className="size-3.5" aria-hidden /> Shuffle
                      </button>
                    </div>
                  )}
                </div>
                {!params.get('genre') && byArtists ? (
                  <ByArtist
                    albums={albums}
                    onOpen={(key) => go({ album: key })}
                    onArtist={(name) => go({ view: 'artists', artist: name, genre: null })}
                  />
                ) : (
                  <Genres
                    albums={albums}
                    genres={genres}
                    hidden={hiddenGenres}
                    chosen={params.get('genre')}
                    mix={mix}
                    whole={query.trim() !== ''}
                    onChoose={(genre) => go({ genre, by: null })}
                    onOpen={(key) => go({ album: key })}
                    onArtists={(genre) => go({ view: 'artists', genre, artist: null })}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>

      {status.known && status.exists && view !== 'bandcamp' && (
        <footer className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4 text-xs text-muted">
          <span>
            {status.tracks.toLocaleString()} songs in {status.folder}
            {status.unplayable > 0 &&
              `, and ${status.unplayable.toLocaleString()} files (such as WMA) that can’t be played here`}
          </span>
          <Listened />
          {inDesktopApp() && (
            <>
              <button
                type="button"
                onClick={onScan}
                disabled={status.scanning}
                className="flex items-center gap-1.5 hover:text-fg"
              >
                <RefreshCw className="size-3.5" aria-hidden /> Look for new music
              </button>
              <button
                type="button"
                onClick={onChoose}
                disabled={status.scanning}
                className="flex items-center gap-1.5 hover:text-fg"
              >
                <FolderOpen className="size-3.5" aria-hidden /> Use another folder
              </button>
              <FindCovers status={status} onFind={onFindCovers} />
            </>
          )}
        </footer>
      )}
    </>
  )
}

/** Whether an artist's songs here are metal; undefined when there are none to tell by. */
function playsMetal(albums: Entry[], artist: string): boolean | undefined {
  const songs = albums.filter((a) => nameKey(a.artist) === nameKey(artist)).flatMap((a) => a.tracks)
  return songs.length ? isMetal(songs) : undefined
}

/** Everything heard here, read again after each song. */
function useListens() {
  const { at, playing } = usePlayer()
  return useQuery({
    queryKey: ['music-listens', at, playing],
    queryFn: allListens,
    staleTime: 0,
    placeholderData: (old) => old,
  })
}

/** How much has been heard so far, to show that it's being kept. */
function Listened() {
  const { data } = useListens()
  if (!data?.length) return null
  const { seconds, plays, since } = listeningTotals(data)
  const minutes = Math.round(seconds / 60)
  return (
    <span>
      Listened for{' '}
      {minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`} (
      {plays.toLocaleString()} {plays === 1 ? 'song' : 'songs'}) since{' '}
      {new Date(since!).toLocaleDateString(undefined, { dateStyle: 'medium' })}
    </span>
  )
}

/** Looks online for the pictures of albums that have none, and says how it went. */
function FindCovers({ status, onFind }: { status: MusicStatus; onFind: () => void }) {
  const { looking, done, total, found, error } = status.covers
  if (looking)
    return (
      <span role="status">
        Looking for covers…{' '}
        {total > 0 &&
          `${done.toLocaleString()} of ${total.toLocaleString()} albums, ${found.toLocaleString()} found. You can go on using Urdr.`}
      </span>
    )
  return (
    <>
      <button
        type="button"
        onClick={onFind}
        disabled={status.scanning}
        title="Looks up albums without a picture on MusicBrainz, by their names"
        className="flex items-center gap-1.5 hover:text-fg"
      >
        <Image className="size-3.5" aria-hidden /> Find missing covers
      </button>
      {error ? (
        <span role="alert">{error}</span>
      ) : (
        total > 0 && (
          <span>
            Found {found.toLocaleString()} of {total.toLocaleString()} missing covers
          </span>
        )
      )}
    </>
  )
}

function Welcome({
  status,
  onScan,
  onChoose,
}: {
  status: MusicStatus
  onScan: () => void
  onChoose: () => void
}) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="font-serif text-2xl font-semibold">Your music</h1>
      <p className="mt-3 text-sm text-muted">
        {status.exists
          ? `Urdr can list and play the songs in ${status.folder}. It only reads them: your files are never changed.`
          : `There’s no folder at ${status.folder}. Choose where your music is.`}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {status.exists && (
          <button
            type="button"
            onClick={onScan}
            className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-fg"
          >
            Look for music
          </button>
        )}
        <button
          type="button"
          onClick={onChoose}
          className="rounded-md border border-border px-4 py-2 text-sm hover:bg-surface-2"
        >
          Choose another folder
        </button>
      </div>
    </div>
  )
}

function Back({ label, title, onBack }: { label: string; title: string; onBack: () => void }) {
  return (
    <div className="mb-5">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> {label}
      </button>
      <h1 className="mt-2 font-serif text-2xl font-semibold">{title}</h1>
    </div>
  )
}

const Empty = () => <p className="py-12 text-center text-sm text-muted">Nothing here.</p>

/** The picture in its files, or else the one the library has. */
function AlbumArt({ album, className }: { album: Entry; className: string }) {
  const drawn = (
    <Cover
      url={album.kept?.coverUrl}
      title={album.title}
      byline={album.artist}
      type="album"
      size={className}
    />
  )
  if (!album.tracks.length) return drawn
  return <Art track={album.tracks[0]} className={className} otherwise={drawn} />
}

/** A genre shows one row until it's opened: as many albums as the grid has columns at each width. */
const ROW = 6
const ONE_ROW =
  'max-sm:[&>:nth-child(n+3)]:hidden max-md:[&>:nth-child(n+4)]:hidden max-lg:[&>:nth-child(n+5)]:hidden'
/** Hides what opens the rest where the row already has every album. */
const ifMore = (albums: number) =>
  albums > ROW
    ? ''
    : albums > 4
      ? 'lg:hidden'
      : albums > 3
        ? 'md:hidden'
        : albums > 2
          ? 'sm:hidden'
          : 'hidden'

/** A few albums of every genre, or all of one. */
function Genres({
  albums,
  genres,
  hidden,
  chosen,
  mix,
  whole,
  onChoose,
  onOpen,
  onArtists,
}: {
  /** Without those of hidden genres. */
  albums: Entry[]
  genres: ReadonlyMap<string, string>
  hidden: readonly string[]
  chosen: string | null
  /** Shuffled by this; otherwise the last played come first. */
  mix: string | null
  /** Show every album, as when searching, instead of a row of each genre. */
  whole: boolean
  onChoose: (genre: string | null) => void
  onOpen: (key: string) => void
  /** Shows who plays a genre. */
  onArtists: (genre: string) => void
}) {
  const listens = useListens()
  const { queue, at } = usePlayer()
  const playing: Track | undefined = queue[at]
  const shelves = useMemo(() => {
    const last = lastPlayed(albums, [
      ...(listens.data ?? []),
      // What's on now is only written down when it ends.
      ...(playing ? [{ ...playing, at: '9999' }] : []),
    ])
    return byGenre(albums, genres).map((s) => ({
      ...s,
      albums: mix ? mixed(s.albums, mix) : recentFirst(s.albums, last),
    }))
  }, [albums, genres, listens.data, playing, mix])
  // Or the albums would change places a moment later.
  if (listens.isLoading) return <Spinner />
  if (chosen)
    return (
      <>
        <Back label="All genres" title={chosen} onBack={() => onChoose(null)} />
        <button
          type="button"
          onClick={() => onArtists(chosen)}
          className="-mt-3 mb-5 block text-sm text-muted underline hover:text-fg"
        >
          Artists in this genre
        </button>
        <AlbumGrid albums={shelves.find((s) => s.name === chosen)?.albums ?? []} onOpen={onOpen} />
      </>
    )
  if (!shelves.length && !hidden.length) return <Empty />
  return (
    <>
      <nav
        aria-label="Genres"
        // One line to swipe along on a touch screen, where the buttons are larger.
        className="mb-8 flex flex-wrap gap-2 touch:-mx-4 touch:flex-nowrap touch:overflow-x-auto touch:px-4 touch:[scrollbar-width:none]"
      >
        {shelves.map((s) => (
          <button
            key={s.name}
            type="button"
            onClick={() => onChoose(s.name)}
            className="shrink-0 rounded-full border border-border px-3 py-1 text-xs hover:bg-surface-2 touch:text-sm"
          >
            {s.name} <span className="text-muted">{s.albums.length.toLocaleString()}</span>
          </button>
        ))}
        {hidden.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => hideGenre(name, false)}
            title={`Show ${name} again`}
            className="shrink-0 rounded-full border border-dashed border-border px-3 py-1 text-xs text-muted hover:text-fg"
          >
            {name}: hidden, show again
          </button>
        ))}
      </nav>
      {shelves.map((s) => (
        <section key={s.name} aria-label={s.name} className="mb-10">
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 className="font-serif text-xl font-semibold">
              <button
                type="button"
                onClick={() => onArtists(s.name)}
                title={`Artists in ${s.name}`}
                className="text-left hover:text-accent hover:underline"
              >
                {s.name}
              </button>
            </h2>
            <span className="flex shrink-0 gap-4 text-sm text-muted">
              <button
                type="button"
                onClick={() => hideGenre(s.name, true)}
                aria-label={`Hide ${s.name}`}
                title="Leaves this genre out of your albums, artists, songs and searches"
                className="hover:text-fg"
              >
                Hide
              </button>
              {!whole && (
                <button
                  type="button"
                  onClick={() => onChoose(s.name)}
                  aria-label={`See all ${s.albums.length} albums in ${s.name}`}
                  className={`hover:text-fg ${ifMore(s.albums.length)}`}
                >
                  See all {s.albums.length.toLocaleString()}
                </button>
              )}
            </span>
          </div>
          <AlbumGrid
            albums={whole ? s.albums : s.albums.slice(0, ROW)}
            onOpen={onOpen}
            oneRow={!whole}
          />
        </section>
      ))}
    </>
  )
}

function AlbumGrid({
  albums,
  onOpen,
  oneRow = false,
}: {
  albums: Entry[]
  onOpen: (key: string) => void
  oneRow?: boolean
}) {
  if (!albums.length) return <Empty />
  return (
    <ul
      className={`grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 ${oneRow ? ONE_ROW : ''}`}
    >
      {albums.map((a) => (
        // Albums off the screen are left undrawn until they're scrolled to.
        <li key={a.key} className="[contain-intrinsic-size:auto_210px] [content-visibility:auto]">
          <AlbumCard album={a} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  )
}

function AlbumCard({
  album: a,
  onOpen,
  underArtist = false,
}: {
  album: Entry
  onOpen: (key: string) => void
  /** Shown under its artist's name, so the year is more use here. */
  underArtist?: boolean
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => onOpen(a.key)}
        className="block w-full text-left hover:opacity-85"
      >
        <AlbumArt album={a} className="aspect-square w-full rounded-sm" />
        <span className="mt-2 block truncate text-sm font-medium" title={a.title}>
          {a.title}
        </span>
        <span className="block truncate text-xs text-muted">
          {underArtist ? (a.year ?? '\u00a0') : a.artist}
        </span>
        {!a.tracks.length && (
          <span className="block truncate text-xs text-accent">
            {a.kept?.bandcamp ? 'On Bandcamp' : 'Not in your folder'}
          </span>
        )}
      </button>
      <div className="pointer-events-none absolute inset-x-0 top-0 aspect-square">
        <AlbumButton title={a.title} tracks={a.tracks} />
      </div>
    </div>
  )
}

/** As wide as its albums need, up to the whole of the grid, at each number of columns. */
const span = (n: number) => {
  const wide = [
    '',
    'lg:col-span-1',
    'lg:col-span-2',
    'lg:col-span-3',
    'lg:col-span-4',
    'lg:col-span-5',
  ]
  return [
    n > 1 ? 'col-span-2' : 'col-span-1',
    n > 2 ? 'sm:col-span-3' : '',
    n > 3 ? 'md:col-span-4' : '',
    wide[n] ?? 'lg:col-span-6',
  ].join(' ')
}

/** Every album, under who made it. Small artists share a row. */
function ByArtist({
  albums,
  onOpen,
  onArtist,
}: {
  albums: Entry[]
  onOpen: (key: string) => void
  onArtist: (name: string) => void
}) {
  const artists = useMemo(() => groupByArtist(albums), [albums])
  const firsts = useMemo(() => {
    const found = new Map<string, string>()
    for (const a of artists) if (!found.has(a.letter)) found.set(a.letter, a.key)
    return found
  }, [artists])
  if (!artists.length) return <Empty />
  const letterOf = (letter: string) => `letter-${letter === '#' ? 'other' : letter}`
  return (
    <>
      {firsts.size > 3 && (
        <nav aria-label="Jump to a letter" className="mb-6 flex flex-wrap gap-0.5 text-sm">
          {[...firsts.keys()].map((letter) => (
            <button
              key={letter}
              type="button"
              aria-label={letter === '#' ? 'Everything else' : letter}
              onClick={() => document.getElementById(letterOf(letter))?.scrollIntoView()}
              className="grid size-7 place-items-center rounded text-muted hover:bg-surface-2 hover:text-fg"
            >
              {letter}
            </button>
          ))}
        </nav>
      )}
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {artists.map((a) => (
          <section
            key={a.key}
            id={firsts.get(a.letter) === a.key ? letterOf(a.letter) : undefined}
            aria-label={a.name}
            className={`grid grid-cols-subgrid scroll-mt-[calc(4.5rem+var(--music,0px))] ${span(a.albums.length)}`}
          >
            <h2 className="col-span-full mb-2 truncate border-t border-border pt-2 text-sm font-semibold">
              {isNobody(a.name) ? (
                a.name
              ) : (
                <button
                  type="button"
                  onClick={() => onArtist(a.name)}
                  title={a.name}
                  className="max-w-full truncate hover:text-accent hover:underline"
                >
                  {a.name}
                </button>
              )}
            </h2>
            <ul className="col-span-full grid grid-cols-subgrid gap-y-6">
              {a.albums.map((album) => (
                <li key={album.key}>
                  <AlbumCard album={album} onOpen={onOpen} underArtist />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

function AlbumPage({
  album,
  metal,
  genre,
  artistUrl,
  onBack,
}: {
  album: Entry
  metal?: boolean
  genre?: string
  /** The artist's page, if there is one. */
  artistUrl?: string
  onBack: () => void
}) {
  const { bandcamp } = album.kept ?? {}
  const various = album.artist === 'Various artists'
  const length = album.tracks.reduce((n, t) => n + (t.seconds ?? 0), 0)
  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back
      </button>
      <div className="my-5 flex flex-wrap items-end gap-6">
        <AlbumArt album={album} className="size-44 rounded-md" />
        <div className="min-w-0 flex-1 max-sm:basis-full">
          <h1 className="font-serif text-2xl font-semibold">{album.title}</h1>
          <p className="mt-1 text-muted">
            {artistUrl ? (
              <Link to={artistUrl} className="hover:text-fg hover:underline">
                {album.artist}
              </Link>
            ) : (
              album.artist
            )}
          </p>
          <p className="mt-1 text-xs text-muted">
            {album.year && `${album.year} · `}
            {genre && (
              <>
                <Link to={genreUrl(genre)} className="hover:text-fg hover:underline">
                  {genre}
                </Link>
                {' · '}
              </>
            )}
            {[
              album.tracks.length
                ? `${album.tracks.length} ${album.tracks.length === 1 ? 'song' : 'songs'}`
                : 'Not in your music folder',
              length && clock(length),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Actions tracks={album.tracks} />
            {(bandcamp || !album.tracks.length) && (
              <PlayOnBandcamp
                title={album.title}
                artist={album.artist}
                kept={album.kept}
                main={!album.tracks.length}
              />
            )}
            <LikeAlbum album={album} />
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
            <AlbumLinks
              artist={various ? undefined : album.artist}
              album={album.title}
              bandcamp={bandcamp?.url}
              metal={metal}
            />
            {album.kept && (
              <Link
                to={`/item/${album.kept.id}`}
                state={{ from: `/music?${new URLSearchParams({ album: album.key })}` }}
                className="text-sm text-muted underline hover:text-fg"
              >
                Rating and notes
              </Link>
            )}
          </div>
        </div>
      </div>
      {album.tracks.length > 0 && <TrackList tracks={album.tracks} numbered />}
    </div>
  )
}

function Actions({
  tracks,
  whole = true,
}: {
  tracks: Track[]
  /** An album or a playlist, which can be downloaded as one. */
  whole?: boolean
}) {
  const [adding, setAdding] = useState(false)
  useDownloads() // Drawn again as songs arrive.
  if (!tracks.length) return null
  const quiet =
    'flex items-center gap-1.5 rounded-full border border-border px-4 py-1.5 text-sm hover:bg-surface-2'
  return (
    <div className="flex flex-wrap gap-2">
      {tracks.some((t) => whereIs(t) === 'here') && (
        <>
          <button
            type="button"
            onClick={() => player.play(tracks)}
            className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg"
          >
            <Play className="size-4" aria-hidden /> Play
          </button>
          <button type="button" onClick={() => player.playShuffled(tracks)} className={quiet}>
            <Shuffle className="size-4" aria-hidden /> Shuffle
          </button>
        </>
      )}
      {whole && <DownloadAlbum tracks={tracks} />}
      <button type="button" onClick={() => setAdding(true)} className={quiet}>
        <ListPlus className="size-4" aria-hidden /> Add to…
      </button>
      {adding && <AddDialog tracks={tracks} onClose={() => setAdding(false)} />}
    </div>
  )
}

const SORTS: Record<TrackSort, string> = {
  artist: 'By artist',
  title: 'By title',
  album: 'By album',
  newest: 'Newest files first',
}

function Songs({
  tracks,
  sort,
  onSort,
}: {
  tracks: Track[]
  sort: string | null
  onSort: (sort: string) => void
}) {
  const by = (sort && sort in SORTS ? sort : 'artist') as TrackSort
  const sorted = useMemo(() => sortTracks(tracks, by), [tracks, by])
  if (!tracks.length) return <Empty />
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <Actions tracks={sorted} whole={false} />
        <span className="flex items-center gap-3 text-xs text-muted">
          {tracks.length.toLocaleString()} songs
          <select
            value={by}
            onChange={(e) => onSort(e.target.value)}
            aria-label="Order"
            className={fieldClass}
          >
            {Object.entries(SORTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </span>
      </div>
      <TrackList tracks={sorted} />
    </>
  )
}

const FAVORITES = 'favourites'

function Playlists({
  tracks,
  query,
  chosen,
  onChoose,
}: {
  tracks: Track[]
  query: string
  chosen: string | null
  onChoose: (id: string | null) => void
}) {
  const { saved } = useSaved()
  const byPath = useMemo(() => new Map(tracks.map((t) => [t.path, t])), [tracks])
  if (!saved) return <Spinner />
  const lists = [{ id: FAVORITES, name: 'Favorites', tracks: saved.favorites }, ...saved.playlists]
  const list = lists.find((l) => l.id === chosen)
  if (!list)
    return (
      <>
        <ul className="divide-y divide-border">
          {lists.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => onChoose(l.id)}
                className="flex w-full items-baseline gap-3 px-2 py-3 text-left hover:bg-surface"
              >
                <span className="font-medium">{l.name}</span>
                <span className="text-xs text-muted">
                  {l.tracks.length} {l.tracks.length === 1 ? 'song' : 'songs'}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted">
          To make a playlist, choose “Add to…” on an album, or the button beside a song.
        </p>
      </>
    )

  const here = searchTracks(
    list.tracks.flatMap((p) => byPath.get(p) ?? []),
    query,
  )
  const missing = list.tracks.filter((p) => !byPath.has(p)).length
  const own = list.id !== FAVORITES
  return (
    <>
      <Back label="All playlists" title={list.name} onBack={() => onChoose(null)} />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <Actions tracks={here} />
        {own && <EditPlaylist key={list.id} {...list} onDeleted={() => onChoose(null)} />}
      </div>
      {missing > 0 && (
        <p className="mb-3 text-sm text-muted">
          {missing} {missing === 1 ? 'song isn’t' : 'songs aren’t'} in your music folder any more,
          or
          {missing === 1 ? ' has' : ' have'} moved.
        </p>
      )}
      {here.length ? (
        <TrackList
          tracks={here}
          onRemove={own ? (t) => removeFromPlaylist(list.id, t) : undefined}
        />
      ) : (
        <Empty />
      )}
    </>
  )
}

function EditPlaylist({
  id,
  name,
  onDeleted,
}: {
  id: string
  name: string
  onDeleted: () => void
}) {
  const [draft, setDraft] = useState(name)
  const [sure, setSure] = useState(false)
  return (
    <span className="flex items-center gap-3 text-sm">
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => (draft.trim() ? renamePlaylist(id, draft.trim()) : setDraft(name))}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-label="Name of the playlist"
        className={fieldClass}
      />
      <button
        type="button"
        onClick={() => {
          if (!sure) return setSure(true)
          deletePlaylist(id)
          onDeleted()
        }}
        className="text-muted underline hover:text-fg"
      >
        {sure ? 'Delete it? The songs stay' : 'Delete'}
      </button>
    </span>
  )
}
