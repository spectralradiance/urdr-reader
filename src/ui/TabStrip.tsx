import { CopyPlus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { tabs, hasTabs, STRIP, useTabs } from './tabs.ts'
import { scaled } from './touch.ts'

/** Opens a second tab, or another. Browsers have a button of their own. */
export function NewTabButton({ className }: { className: string }) {
  const navigate = useNavigate()
  if (!hasTabs) return null
  return (
    <button
      type="button"
      onClick={() => tabs.open('/library', navigate)}
      aria-label="New tab"
      title="New tab (Ctrl+T)"
      className={className}
    >
      <CopyPlus className="size-4.5" aria-hidden />
    </button>
  )
}

/** The open tabs, under the bar at the top of the page. Nothing while there's only one. */
export function TabStrip() {
  const { tabs: all, active } = useTabs()
  const navigate = useNavigate()
  const front = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // In braces: it returns a promise, which React would take for a clean-up.
    void front.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  if (!hasTabs || all.length < 2) return null
  return (
    <div
      className="flex shrink-0 items-stretch border-t border-border bg-surface-2 text-xs"
      style={{ height: scaled(STRIP) }}
    >
      <div
        role="tablist"
        aria-label="Open pages"
        className="flex min-w-0 flex-1 items-end gap-px overflow-x-auto overflow-y-hidden pl-1.5 [scrollbar-width:none]"
      >
        {all.map((tab) => {
          const on = tab.id === active
          return (
            <div
              key={tab.id}
              ref={on ? front : undefined}
              // The middle button closes a tab, as in browsers.
              onAuxClick={(e) => e.button === 1 && tabs.close(tab.id, navigate)}
              className={`flex h-7.5 max-w-52 min-w-24 shrink-0 items-center rounded-t-lg ${on ? 'bg-bg' : 'text-muted hover:bg-bg/50 hover:text-fg'}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={on}
                title={tab.title}
                onClick={() => tabs.select(tab.id, navigate)}
                className="h-full min-h-0 min-w-0 flex-1 truncate pl-3 text-left"
              >
                {tab.title}
              </button>
              <button
                type="button"
                onClick={() => tabs.close(tab.id, navigate)}
                aria-label={`Close ${tab.title}`}
                className="mx-1 grid size-5 min-h-0 min-w-0 shrink-0 touch:size-7 place-items-center rounded hover:bg-surface-2"
              >
                <X className="size-3" aria-hidden />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
