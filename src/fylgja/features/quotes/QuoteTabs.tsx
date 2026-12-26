import { NavLink } from 'react-router'

/** Between the quotes kept and the search for more. */
export function QuoteTabs() {
  return (
    <nav aria-label="Quotes" className="mb-4 flex gap-1">
      {[
        { to: '/quotes', label: 'Your quotes' },
        { to: '/quotes/find', label: 'Find quotes' },
      ].map(({ to, label }) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) =>
            `rounded-md px-3 py-1.5 text-sm ${
              isActive
                ? 'bg-[var(--surface-2)] font-medium'
                : 'text-[var(--muted)] hover:text-[var(--fg)]'
            }`
          }
        >
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
