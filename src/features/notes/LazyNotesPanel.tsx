import { lazy, Suspense, type ComponentProps } from 'react'

const Panel = lazy(async () => ({ default: (await import('./NotesPanel.tsx')).NotesPanel }))

/** The notes beside the page. Their editor is large, so it's fetched once they're opened. */
export const NotesPanel = (props: ComponentProps<typeof Panel>) => (
  <Suspense>
    <Panel {...props} />
  </Suspense>
)
