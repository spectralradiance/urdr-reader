import { Plus, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { MiniPlayer } from '../features/music/MiniPlayer.tsx'
import { tabs, TABS_HEIGHT, useTabs } from './tabs.ts'

/** The tabs along the top of the desktop app, with what's playing at the end. */
export function TabStrip() {
  const { tabs: all, active } = useTabs()
  const navigate = useNavigate()
  const front = useRef<HTMLDivElement>(null)
  useEffect(() => front.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), [active])

  return (
    <div
      className="sticky top-0 z-35 flex items-stretch border-b border-border bg-surface-2 text-xs"
      style={{ height: TABS_HEIGHT }}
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
                className="h-full min-w-0 flex-1 truncate pl-3 text-left"
              >
                {tab.title}
              </button>
              <button
                type="button"
                onClick={() => tabs.close(tab.id, navigate)}
                aria-label={`Close ${tab.title}`}
                className="mx-1 grid size-5 shrink-0 place-items-center rounded hover:bg-surface-2"
              >
                <X className="size-3" aria-hidden />
              </button>
            </div>
          )
        })}
        <button
          type="button"
          onClick={() => tabs.open('/library', navigate)}
          aria-label="New tab"
          title="New tab (Ctrl+T)"
          className="mb-1 ml-1 grid size-6 shrink-0 place-items-center rounded hover:bg-bg/60"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
      <MiniPlayer />
    </div>
  )
}
