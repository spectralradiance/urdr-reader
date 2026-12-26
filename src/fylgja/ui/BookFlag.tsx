import { useState } from 'react'
import { CategoryPicker } from '../features/categories/CategoryPicker.tsx'
import { useFields, useLibrary } from '../library/LibraryContext.tsx'
import { FLAGGED_GROUP } from '../model/types.ts'
import { BestButton } from './BestButton.tsx'

/** A book's heart. When favorites have categories of their own, it also asks which it goes in. */
export function BookFlag({
  id,
  title,
  best,
  className,
}: {
  id: string
  title: string
  best?: boolean
  className?: string
}) {
  const library = useLibrary()
  const fields = useFields()
  // The categories are for books: an album is just liked.
  const grouped =
    library.getItem(id)?.type !== 'album' && fields.some((f) => f.id === FLAGGED_GROUP)
  const [filing, setFiling] = useState(false)
  return (
    <>
      <BestButton
        name={title}
        best={best}
        onSet={async (on) => {
          // With categories, taking it out is a button in the dialog: it loses them.
          if (on || !grouped) await library.update(id, { best: on })
          if (grouped) setFiling(true)
        }}
        className={className}
      />
      {filing && (
        <CategoryPicker ids={[id]} group={FLAGGED_GROUP} onClose={() => setFiling(false)} />
      )}
    </>
  )
}
