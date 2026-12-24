import { useSearchParams } from 'react-router'
import { useLibrary, useLibraryVersion } from '../library/LibraryContext.tsx'
import { fieldClass } from './controls.tsx'

/** Address value for people in no category. */
export const UNCATEGORIZED = '-'

/** A menu of people's categories, kept in the address as `cat`. Hidden until there are some. */
export function CategoryFilter({ withNone = false }: { withNone?: boolean }) {
  const library = useLibrary()
  useLibraryVersion()
  const [params, setParams] = useSearchParams()
  const categories = library.personCategories()
  const value = params.get('cat') ?? ''
  if (categories.length === 0 && !value) return null
  return (
    <select
      aria-label="Author category"
      value={categories.find((c) => c.name.toLowerCase() === value.toLowerCase())?.name ?? value}
      onChange={(e) => {
        const next = new URLSearchParams(params)
        if (e.target.value) next.set('cat', e.target.value)
        else next.delete('cat')
        setParams(next, { replace: true })
      }}
      className={`${fieldClass} max-w-56`}
    >
      <option value="">Any author category</option>
      {withNone && <option value={UNCATEGORIZED}>No category yet</option>}
      {categories.map((c) => (
        <option key={c.name} value={c.name}>
          {c.name}
          {withNone && ` (${c.count})`}
        </option>
      ))}
    </select>
  )
}
