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

/** Mark on a blue tile: the app icon. */
export function LogoTile({ size = 32 }: { size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-[10px] bg-[linear-gradient(140deg,#3d7dff,#1e4fc2)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_6px_18px_-6px_rgb(47_111_232/0.8)]"
      style={{ width: size, height: size }}>
      <svg width={size * 0.72} height={size * 0.72} viewBox="0 0 32 32" aria-hidden>
        <path d="M23.66 9.57A10 10 0 1 0 23.66 22.43" fill="none" stroke="currentColor" strokeWidth="4.2" />
        <path d="M25.4 12.58A10 10 0 0 1 25.4 19.42" fill="none" stroke="#9cdcff" strokeWidth="4.2" />
      </svg>
    </span>
  )
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5 text-text" aria-label="Callboard">
      <LogoTile size={32} />
      <span className="text-[18px] font-bold tracking-[-0.01em]">Callboard</span>
    </span>
  )
}
