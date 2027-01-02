import { loadVoices } from '@norn-apps/speech'
import { KOKORO_VOICES } from '@norn-apps/speech-kokoro'
import { useQuery } from '@tanstack/react-query'
import { Heart, Play, Square } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSettings } from '../../../features/reader/settings.ts'
import { engine, kokoroStatusStore, speaker } from '../../../features/tts/speaker.ts'
import { isKokoro, type Voice } from '../../../features/tts/voices.ts'
import { fieldClass } from '../../ui/controls.tsx'

/** What a voice says when it's tried, in its own language where there's a line for it. */
const SAMPLES: Record<string, string> = {
  en: 'The year turns, the river rises, and the old stories are told again by the fire.',
  de: 'Das Jahr wendet sich, der Fluss steigt, und am Feuer erzählt man die alten Geschichten.',
  es: 'El año gira, el río crece, y junto al fuego se cuentan otra vez las viejas historias.',
  fr: 'L’année tourne, la rivière monte, et près du feu on raconte encore les vieilles histoires.',
  it: 'L’anno gira, il fiume sale, e accanto al fuoco si raccontano ancora le vecchie storie.',
}

const languageNames = new Intl.DisplayNames(undefined, { type: 'language' })

function languageOf(tag: string): string {
  try {
    // Some systems write en_US.
    return languageNames.of(tag.replace('_', '-')) ?? tag
  } catch {
    return tag
  }
}

/** The maker's grade and where the voice is made, under its name. */
const detailOf = (voice: Voice) =>
  isKokoro(voice)
    ? `${languageOf(voice.lang)}, ${voice.gender}, quality ${voice.grade}`
    : `${languageOf(voice.lang)}${voice.localService ? '' : ', online: the text is sent to its maker'}`

/** Kokoro's names carry "(Kokoro, US female)" for the reader's menu; here that's said beside them. */
const nameOf = (voice: Voice) =>
  isKokoro(voice) ? voice.name.replace(/ \(Kokoro.*\)$/, '') : voice.name

/** Browsing the voices for reading aloud: hearing each one, and marking favorites. */
export function VoiceSettings() {
  const [settings, update] = useSettings()
  const [search, setSearch] = useState('')
  const [showFavorites, setShowFavorites] = useState(false)
  const { trying, failed, toggle } = useSample(settings.ttsRate)
  const status = useSyncExternalStore(kokoroStatusStore.subscribe, kokoroStatusStore.getSnapshot)
  const browserVoices = useQuery({
    queryKey: ['tts-voices'],
    queryFn: loadVoices,
    staleTime: Infinity,
  })

  const favorites = settings.ttsFavorites ?? []
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = (voice: Voice) => {
    if (showFavorites && !favorites.includes(voice.voiceURI)) return false
    const text = `${nameOf(voice)} ${detailOf(voice)}`.toLowerCase()
    // Whole words from their start, so that "male" doesn't find "female".
    return words.every((word) => text.split(/[\s,()]+/).some((t) => t.startsWith(word)))
  }
  const groups: { title: string; voices: Voice[] }[] = [
    { title: 'Kokoro (neural, made on this device)', voices: KOKORO_VOICES.filter(shown) },
    { title: 'This device’s voices', voices: (browserVoices.data ?? []).filter(shown) },
  ].filter((group) => group.voices.length > 0)

  const mark = (uri: string) =>
    update({
      ttsFavorites: favorites.includes(uri)
        ? favorites.filter((f) => f !== uri)
        : [...favorites, uri],
    })

  return (
    <section id="voices" className="mt-10">
      <h2 className="font-medium">AI and reading aloud</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Try the voices and give the ones you like a heart. Kokoro’s are made by an AI model that
        runs on this device; the first one you play downloads it, once.
      </p>

      <label className="mt-3 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 accent-[var(--accent)]"
          checked={settings.ttsFavoritesOnly ?? false}
          onChange={(e) => update({ ttsFavoritesOnly: e.target.checked })}
        />
        <span>
          Only offer my favorites when reading
          <span className="block text-[var(--muted)]">
            A language with no favorite still offers all of its voices.
          </span>
        </span>
      </label>

      <div className="mt-3 flex gap-2">
        <input
          type="search"
          aria-label="Find a voice"
          placeholder="Find a voice: a name, British, male…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${fieldClass} min-w-0 flex-1`}
        />
        <button
          type="button"
          aria-pressed={showFavorites}
          onClick={() => setShowFavorites(!showFavorites)}
          className={`rounded-md border px-3 py-2 text-sm ${
            showFavorites
              ? 'border-[var(--accent)] text-[var(--accent)]'
              : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--fg)]'
          }`}
        >
          Favorites ({favorites.length})
        </button>
      </div>

      <p className="mt-2 text-sm text-[var(--muted)] empty:hidden" aria-live="polite">
        {trying?.startsWith('kokoro:') &&
          status.state === 'loading' &&
          (status.fraction === null || status.fraction >= 1
            ? 'Starting Kokoro…'
            : `Getting Kokoro ready: ${Math.round(status.fraction * 100)}%`)}
        {failed && 'That voice couldn’t be played.'}
      </p>

      <div className="mt-3 max-h-96 overflow-y-auto rounded-md border border-[var(--border)]">
        {groups.length === 0 && (
          <p className="p-3 text-sm text-[var(--muted)]">
            {showFavorites && favorites.length === 0
              ? 'No favorites yet. Give a voice a heart to keep it here.'
              : 'No voice matches that.'}
          </p>
        )}
        {groups.map((group) => (
          <div key={group.title}>
            <h3 className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--muted)]">
              {group.title}
            </h3>
            <ul>
              {group.voices.map((voice) => {
                const name = nameOf(voice)
                const playing = trying === voice.voiceURI
                const favorite = favorites.includes(voice.voiceURI)
                return (
                  <li key={voice.voiceURI} className="flex items-center gap-3 px-3 py-1.5">
                    <button
                      type="button"
                      onClick={() => toggle(voice)}
                      aria-label={playing ? `Stop ${name}` : `Hear ${name}`}
                      title={playing ? 'Stop' : 'Hear it'}
                      className="shrink-0 rounded-full border border-[var(--border)] p-2 hover:border-[var(--accent)]"
                    >
                      {playing ? (
                        <Square aria-hidden size={14} fill="currentColor" />
                      ) : (
                        <Play aria-hidden size={14} fill="currentColor" />
                      )}
                    </button>
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block truncate">{name}</span>
                      <span className="block text-xs text-[var(--muted)]">{detailOf(voice)}</span>
                    </span>
                    <button
                      type="button"
                      aria-pressed={favorite}
                      aria-label={`${name} is a favorite`}
                      title={favorite ? 'A favorite' : 'Add to favorites'}
                      onClick={() => mark(voice.voiceURI)}
                      className={`shrink-0 p-2 ${
                        favorite
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--muted)] hover:text-[var(--fg)]'
                      }`}
                    >
                      <Heart aria-hidden size={16} fill={favorite ? 'currentColor' : 'none'} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Plays one voice's sample at a time, at the reading speed. */
function useSample(rate: number) {
  /** voiceURI of the voice being heard. */
  const [trying, setTrying] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  /** Bumped by each start and stop, so what a stopped sample reports late is ignored. */
  const run = useRef(0)

  const stop = () => {
    run.current += 1
    engine.cancel()
    setTrying(null)
  }

  // Leaving the page stops it.
  useEffect(
    () => () => {
      run.current += 1
      engine.cancel()
    },
    [],
  )

  const toggle = (voice: Voice) => {
    const again = trying === voice.voiceURI
    speaker.stop()
    stop()
    setFailed(false)
    if (again) return
    const mine = run.current
    const finish = (error: boolean) => {
      if (mine !== run.current) return
      setTrying(null)
      setFailed(error)
    }
    setTrying(voice.voiceURI)
    const text = SAMPLES[voice.lang.slice(0, 2).toLowerCase()] ?? nameOf(voice)
    engine.speak(
      { text, voice, lang: voice.lang, rate },
      { end: () => finish(false), error: () => finish(true) },
    )
  }

  return { trying, failed, toggle }
}
