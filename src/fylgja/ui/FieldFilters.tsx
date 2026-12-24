import { useSearchParams } from 'react-router'
import { useFields } from '../library/LibraryContext.tsx'
import { ANY_OPTION } from '../library/sqlIndex.ts'
import type { FieldDef } from '../model/types.ts'
import { fieldClass } from './controls.tsx'

/** Field filters live in the address as `f.<field id>`, so a filtered view can be revisited. */
const param = (id: string) => `f.${id}`

/** The filters chosen in the address, leaving out fields that no longer exist. */
export function fieldFilter(params: URLSearchParams, fields: FieldDef[]): Record<string, string> {
  return Object.fromEntries(
    fields.flatMap((f) => {
      const value = params.get(param(f.id))
      return value ? [[f.id, value]] : []
    }),
  )
}

/** One menu for each of the user's fields. */
export function FieldFilters() {
  const fields = useFields()
  const [params, setParams] = useSearchParams()
  return fields.map((f) => (
    <select
      key={f.id}
      aria-label={f.name}
      value={params.get(param(f.id)) ?? ''}
      onChange={(e) => {
        const next = new URLSearchParams(params)
        if (e.target.value) next.set(param(f.id), e.target.value)
        else next.delete(param(f.id))
        setParams(next, { replace: true })
      }}
      className={`${fieldClass} max-w-56`}
    >
      <option value="">{f.name}</option>
      <option value={ANY_OPTION}>Any set</option>
      {f.options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  ))
}
