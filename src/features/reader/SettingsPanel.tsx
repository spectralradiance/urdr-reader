import { Minus, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { FONT_KINDS, FONTS, type Font, type ReaderSettings } from './settings.ts'
import { ThemePicker } from './ThemePicker.tsx'

export function SettingsPanel({
  settings,
  update,
  canSpread,
  focused,
  poem,
}: {
  settings: ReaderSettings
  update: (patch: Partial<ReaderSettings>) => void
  canSpread: boolean
  /** In the reader view, which alone has pages to turn. */
  focused: boolean
  poem: boolean
}) {
  return (
    <div className="space-y-6 p-2 text-sm">
      {focused && <PageSettings settings={settings} update={update} canSpread={canSpread} />}

      <Row label="Theme">
        <ThemePicker settings={settings} update={update} />
      </Row>

      <Row label="Font">
        <div className="space-y-3">
          {FONT_KINDS.map(({ kind, label }) => (
            <div key={kind} role="group" aria-label={label}>
              <p className="mb-1.5 text-xs text-muted">{label}</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(FONTS) as Font[])
                  .filter((id) => FONTS[id].kind === kind)
                  .map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update({ font: id })}
                      aria-pressed={settings.font === id}
                      className={`truncate rounded-md border px-2 py-2 text-base last:odd:col-span-2 ${settings.font === id ? 'border-accent text-accent' : 'border-border'}`}
                      style={{ fontFamily: FONTS[id].stack }}
                    >
                      {FONTS[id].label}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </Row>

      <Stepper
        label="Text size"
        value={`${settings.size}px`}
        onDec={() => update({ size: Math.max(14, settings.size - 1) })}
        onInc={() => update({ size: Math.min(32, settings.size + 1) })}
      />
      <Stepper
        label="Line spacing"
        value={settings.leading.toFixed(2)}
        onDec={() => update({ leading: Math.max(1.2, +(settings.leading - 0.1).toFixed(2)) })}
        onInc={() => update({ leading: Math.min(2.2, +(settings.leading + 0.1).toFixed(2)) })}
      />
      <Stepper
        label="Line width"
        value={`${settings.width} em`}
        onDec={() => update({ width: Math.max(24, settings.width - 2) })}
        onInc={() => update({ width: Math.min(60, settings.width + 2) })}
      />

      <Toggle
        label="Justify and hyphenate"
        checked={settings.justify}
        onChange={(justify) => update({ justify })}
      />

      {!poem && (
        <p className="text-xs text-muted touch:hidden">
          Keys:{' '}
          {focused && settings.mode === 'paged' && (
            <>
              <kbd>←</kbd> <kbd>→</kbd> or <kbd>space</kbd> turn pages ·{' '}
            </>
          )}
          {focused ? (
            <>
              <kbd>Esc</kbd> leaves focus
            </>
          ) : (
            <>
              <kbd>f</kbd> focus
            </>
          )}{' '}
          · <kbd>[</kbd> <kbd>]</kbd> chapters · <kbd>t</kbd> contents
        </p>
      )}
    </div>
  )
}

/** Reading by the page or by scrolling, and how the pages behave. */
export function PageSettings({
  settings,
  update,
  canSpread,
}: {
  settings: ReaderSettings
  update: (patch: Partial<ReaderSettings>) => void
  canSpread: boolean
}) {
  return (
    <div className="space-y-4">
      <Row label="Read by">
        <Segmented
          value={settings.mode}
          options={[
            { value: 'paged', label: 'Pages' },
            { value: 'scroll', label: 'Scrolling' },
          ]}
          onChange={(mode) => update({ mode })}
        />
      </Row>
      {settings.mode === 'paged' && (
        <>
          <Row label="Turning a page">
            <Segmented
              value={settings.pageTurn}
              options={[
                { value: 'slide', label: 'Slide' },
                { value: 'fade', label: 'Fade' },
                { value: 'none', label: 'Instant' },
              ]}
              onChange={(pageTurn) => update({ pageTurn })}
            />
          </Row>
          <Row label="Margins">
            <Segmented
              value={settings.margins}
              options={[
                { value: 'narrow', label: 'Narrow' },
                { value: 'medium', label: 'Medium' },
                { value: 'wide', label: 'Wide' },
              ]}
              onChange={(margins) => update({ margins })}
            />
          </Row>
          <Toggle
            label="Fill the screen, hiding the bars"
            checked={settings.fullPage}
            onChange={(fullPage) => update({ fullPage })}
          />
          {settings.fullPage && (
            <Row label="At the foot of the page">
              <Segmented
                value={settings.foot}
                options={[
                  { value: 'page', label: 'Page' },
                  { value: 'time', label: 'Time left' },
                  { value: 'percent', label: '%' },
                  { value: 'none', label: 'Nothing' },
                ]}
                onChange={(foot) => update({ foot })}
              />
            </Row>
          )}
          <Toggle
            label="Tap or click the sides to turn"
            checked={settings.tapToTurn}
            onChange={(tapToTurn) => update({ tapToTurn })}
          />
          {canSpread && (
            <Toggle
              label="Two pages side by side"
              checked={settings.spread}
              onChange={(spread) => update({ spread })}
            />
          )}
        </>
      )}
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
      {children}
    </div>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex rounded-full bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`flex-1 rounded-full py-1.5 ${value === o.value ? 'bg-bg font-medium shadow-sm' : 'text-muted'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Stepper({
  label,
  value,
  onDec,
  onInc,
}: {
  label: string
  value: string
  onDec: () => void
  onInc: () => void
}) {
  return (
    <div className="flex items-center justify-between">
      <span>{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onDec}
          className="grid size-8 place-items-center rounded-full border border-border hover:bg-surface-2"
          aria-label={`Decrease ${label.toLowerCase()}`}
        >
          <Minus className="size-4" aria-hidden />
        </button>
        <span className="w-16 text-center text-muted tabular-nums">{value}</span>
        <button
          type="button"
          onClick={onInc}
          className="grid size-8 place-items-center rounded-full border border-border hover:bg-surface-2"
          aria-label={`Increase ${label.toLowerCase()}`}
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 accent-[var(--accent)]"
      />
    </label>
  )
}
