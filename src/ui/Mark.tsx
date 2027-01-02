/** Urdr's mark, in the colour of the words around it: a well whose water is an open book. Drawn in norns-kit. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="76 76 360 360" className={className} fill="currentColor" aria-hidden>
    <mask id="urdr-mark">
      <circle cx="256" cy="256" r="174" fill="#fff" />
      <g fill="none" stroke="#000" strokeWidth="24">
        <path d="M36 284C124 246 212 268 256 318C300 268 388 246 476 284" />
        <path d="M36 346C124 308 212 330 256 380C300 330 388 308 476 346" />
      </g>
    </mask>
    <g mask="url(#urdr-mark)">
      <path d="M36 218C124 180 212 202 256 252C300 202 388 180 476 218V480H36Z" />
      <circle cx="256" cy="256" r="157" fill="none" stroke="currentColor" strokeWidth="34" />
    </g>
  </svg>
)
