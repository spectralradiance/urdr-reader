import { SoundControls } from './SoundControls.tsx'

/** The background sounds, on a page of their own under Listen. The readers open them in a panel. */
export function SoundsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-8">
      <h1 className="mb-5 font-serif text-2xl font-semibold">Background sounds</h1>
      <SoundControls wide />
    </div>
  )
}
