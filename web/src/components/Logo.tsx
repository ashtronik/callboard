/**
 * Callboard mark: a ring split into two arcs. The long arc is the "C"; the
 * short blue arc closing part of its gap is the call: one outcome's share of
 * the whole, like a probability on the board. Flat colors only.
 */
export function LogoMark({ size = 28, accent = true }: { size?: number; accent?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Callboard" className="shrink-0">
      <path d="M23.66 9.57A10 10 0 1 0 23.66 22.43" fill="none" stroke="currentColor" strokeWidth="4.2" />
      <path d="M25.4 12.58A10 10 0 0 1 25.4 19.42" fill="none" stroke={accent ? 'var(--color-brand)' : 'currentColor'} strokeWidth="4.2" />
    </svg>
  )
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-text">
      <LogoMark size={26} />
      <span className="text-[15px] font-bold tracking-[0.14em]">CALLBOARD</span>
    </span>
  )
}
