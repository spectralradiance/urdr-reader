import { useState, type FormEvent } from 'react'
import { joinComputer } from '../../storage/computer.ts'
import { fieldClass } from '../../ui/controls.tsx'

const guess = () => (/Mobile/.test(navigator.userAgent) ? 'My phone' : 'My tablet')

/** The first thing a new device shows when it opens Urdr from the user's computer. */
export function Join() {
  const [code, setCode] = useState('')
  const [name, setName] = useState(guess)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await joinComputer(code, name)
      location.replace('/library')
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'Your computer can’t be reached. Is Urdr open on it?'
          : err instanceof Error
            ? err.message
            : String(err),
      )
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-sm px-6 py-16">
      <h1 className="font-serif text-2xl font-semibold">Connect to your computer</h1>
      <p className="mt-3 text-sm text-muted">
        In Urdr on your computer, open Settings, then Your other devices, and choose Add a device.
        Type the code it shows here.
      </p>
      <form onSubmit={(e) => void submit(e)} className="mt-6 grid gap-4 text-sm">
        <label className="grid gap-1">
          <span className="font-medium">Code</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={`${fieldClass} text-lg tracking-widest uppercase`}
          />
        </label>
        <label className="grid gap-1">
          <span className="font-medium">A name for this device</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} />
        </label>
        {error && <p role="alert">{error}</p>}
        <div>
          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="rounded-md bg-accent px-4 py-2 font-medium text-accent-fg disabled:opacity-60"
          >
            {busy ? 'Connecting…' : 'Connect'}
          </button>
        </div>
      </form>
    </main>
  )
}
