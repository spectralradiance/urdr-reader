import { PALETTES, type Palette, type ReaderSettings, type Theme } from './settings.ts'

const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'Auto' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'black', label: 'Black' },
]

/** Light or dark, and the palette. Used in the reader's panel and on the Settings page. */
export function ThemePicker({
  settings,
  update,
}: {
  settings: ReaderSettings
  update: (patch: Partial<ReaderSettings>) => void
}) {
  return (
    <div className="space-y-3 text-sm">
      <div role="group" aria-label="Theme" className="flex rounded-full bg-surface-2 p-1">
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => update({ theme: t.id })}
            aria-pressed={settings.theme === t.id}
            className={`flex-1 rounded-full border py-1.5 ${settings.theme === t.id ? 'border-accent bg-bg font-medium' : 'border-transparent text-muted'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Palette" className="grid grid-cols-3 gap-2">
        {Object.entries(PALETTES).map(([id, p]) => (
          <button
            key={id}
            type="button"
            onClick={() => update({ palette: id as Palette })}
            aria-pressed={settings.palette === id}
            className={`rounded-md border p-1.5 text-xs ${settings.palette === id ? 'border-accent font-medium text-accent' : 'border-border'}`}
          >
            <span aria-hidden className="mb-1.5 flex overflow-hidden rounded border border-border">
              {[p.light, p.dark].map(([bg, fg, accent]) => (
                <span
                  key={bg}
                  className="flex h-8 flex-1 items-center justify-center gap-1 font-serif text-base"
                  style={{ background: bg, color: fg }}
                >
                  a
                  <span className="size-2 rounded-full" style={{ background: accent }} />
                </span>
              ))}
            </span>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  )
}
