import type { ReactNode } from 'react'
import clsx from 'clsx'

/** Filters: one line of chips on a wide screen, a block of equal buttons with straight edges on anything smaller. */
const TILES = 'max-xl:grid max-xl:[&>button]:h-9 max-xl:[&>button]:justify-center max-xl:[&>button]:rounded-lg max-xl:[&>button]:px-1 max-xl:[&>button[aria-selected=false]]:border-border max-xl:[&>button[aria-selected=false]]:bg-surface'

export function ScrollRow({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  return <div role="tablist" aria-label={label} className={clsx('min-w-0 items-center gap-1.5 xl:flex xl:gap-1', TILES, className)}>{children}</div>
}
