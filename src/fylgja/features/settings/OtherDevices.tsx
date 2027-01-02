import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { connectExchange, isExchange } from '../../sync/exchange.ts'
import { useSyncController, useSyncState } from '../../sync/SyncContext.tsx'
import { timeAgo } from '../../ui/time.ts'

/** What the desktop app says about sharing with other devices (desktop/share.ts). */
interface Sharing {
  on: boolean
  error?: string
  port: number
  /** Whether it goes on while Urdr is closed; null where nothing can do that. */
  whenClosed: boolean | null
  devices: { id: string; name: string; added: string; seen: string }[]
  network: { installed: boolean; connected: boolean; address?: string; ready: boolean }
}

async function ask<T = Sharing>(path = '', method = 'GET'): Promise<T> {
  const response = await fetch(`/sharing${path}`, { method, headers: { 'x-urdr': '1' } })
  if (!response.ok) throw new Error(await response.text())
  return (await response.json()) as T
}

const main =
  'rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-60'
const muted = 'text-[var(--muted)]'

/** In the desktop app: lets the user's phone and tablet use this computer's library and music. */
export function OtherDevices() {
  const controller = useSyncController()
  const { repo } = useSyncState()
  const client = useQueryClient()
  const key = ['sharing']
  const { data, error: unread } = useQuery({
    queryKey: key,
    queryFn: () => ask(),
    staleTime: 0,
    // While it's being set up, and while a new device may be joining.
    refetchInterval: 5000,
  })
  const [code, setCode] = useState<{ text: string; devices: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const act = async (what: () => Promise<Sharing | void>) => {
    setBusy(true)
    setError(null)
    try {
      const next = await what()
      if (next) client.setQueryData(key, next)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const elsewhere = repo !== null && !isExchange(repo)
  const turnOn = () =>
    act(async () => {
      const next = await ask('/on', 'POST')
      if (next.on && !isExchange(repo)) await connectExchange(controller)
      return next
    })
  const turnOff = () =>
    act(async () => {
      setCode(null)
      if (isExchange(repo)) await controller.disconnect()
      return ask('/off', 'POST')
    })

  const showCode = async (devices: number) => {
    const { code: text, until } = await ask<{ code: string; until: number }>('/code', 'POST')
    const next = { text, devices }
    setCode(next)
    setTimeout(() => setCode((now) => (now === next ? null : now)), until - Date.now())
  }

  const problem = error ?? data?.error ?? (unread ? unread.message : null)
  // Used, once there's one device more.
  const shown = code && data?.devices.length === code.devices ? code : null
  return (
    <section id="devices" className="mt-10 text-sm">
      <h2 className="text-base font-medium">Your other devices</h2>
      <p className={`mt-1 ${muted}`}>
        Use this library and your music on a phone or tablet, straight from this computer. Nothing
        is stored anywhere else. They sync and play music while{' '}
        {data?.whenClosed ? 'the computer is awake' : 'Urdr is open here and the computer is awake'}
        ; what’s downloaded to a device works without it.
      </p>
      {problem && (
        <p role="alert" className="mt-3 rounded-md border border-[var(--border)] p-3">
          {problem}
        </p>
      )}
      {data && !data.on && (
        <div className="mt-3">
          {elsewhere ? (
            <p>
              This library syncs with {repo.name}. To use this instead, disconnect from that first,
              under Sync below.
            </p>
          ) : (
            <button type="button" disabled={busy} onClick={() => void turnOn()} className={main}>
              Turn on
            </button>
          )}
        </div>
      )}
      {data?.on && (
        <div className="mt-4 grid gap-4">
          <Address {...data} />
          {shown ? (
            <div>
              <p className="font-medium">The code for the new device</p>
              <p className="mt-1 font-mono text-2xl tracking-widest select-text">{shown.text}</p>
              <p className={`mt-1 ${muted}`}>It lets in one device, within ten minutes.</p>
            </div>
          ) : (
            <div>
              <button
                type="button"
                disabled={busy}
                className={main}
                onClick={() => void act(() => showCode(data.devices.length))}
              >
                Add a device
              </button>
            </div>
          )}
          {data.devices.length > 0 && (
            <ul className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">
              {data.devices.map((d) => (
                <li key={d.id} className="flex flex-wrap items-baseline gap-x-3 p-3">
                  <span className="font-medium">{d.name}</span>
                  <span className={`flex-1 ${muted}`}>Used {timeAgo(d.seen)}</span>
                  <button
                    type="button"
                    className="underline"
                    title="It keeps what it has downloaded, but gets nothing more from here"
                    onClick={() => void act(() => ask(`/devices/${d.id}`, 'DELETE'))}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {data.whenClosed !== null && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={data.whenClosed}
                disabled={busy}
                onChange={(e) => {
                  const to = e.target.checked ? 'on' : 'off'
                  void act(() => ask(`/when-closed/${to}`, 'POST'))
                }}
              />
              <span>
                Keep this going while Urdr is closed
                <span className={`block ${muted}`}>
                  What your devices send is put in your library when you next open Urdr.
                </span>
              </span>
            </label>
          )}
          <div>
            <button
              type="button"
              disabled={busy}
              className="underline"
              onClick={() => void turnOff()}
            >
              Turn off
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

/** Where to open Urdr on the other device, or what's still missing for that. */
function Address({ network, port }: Sharing) {
  if (network.ready)
    return (
      <div>
        <p className="font-medium">Open this address on the device</p>
        <p className="mt-1 font-mono break-all select-text">{network.address}</p>
        <p className={`mt-1 ${muted}`}>
          In Chrome’s menu there, choose Add to Home screen to install it.
        </p>
      </div>
    )
  return (
    <div className="rounded-md border border-[var(--border)] p-3">
      <p className="font-medium">First, a private network between your devices</p>
      <p className={`mt-1 ${muted}`}>
        {!network.installed
          ? 'Install Tailscale on this computer and on the other device, and sign in to the same account on both. Any other private network that gives this computer an HTTPS address works too.'
          : !network.connected
            ? 'Tailscale is installed. Open it and sign in, here and on the other device.'
            : 'Tailscale is connected. Run this once in a terminal, so that your devices, and only they, can open Urdr:'}
      </p>
      {network.connected && (
        <p className="mt-2 font-mono break-all select-text">tailscale serve --bg {port}</p>
      )}
    </div>
  )
}
