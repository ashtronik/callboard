/**
 * Callboard mark: a "C" left open on the right, with the call (the square)
 * placed in the gap before the ring closes: calling it before it happens.
 * Flat colors only.
 */
export function LogoMark({ size = 28, accent = true }: { size?: number; accent?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Callboard" className="shrink-0">
      <path d="M22.4 9.6A9 9 0 1 0 22.4 22.4" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="square" />
      <rect x="21.2" y="13.6" width="4.8" height="4.8" rx="1" fill={accent ? '#35c98a' : 'currentColor'} />
    </svg>
  )
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-text">
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-[0.08em]">CALLBOARD</span>
    </span>
  )
}
