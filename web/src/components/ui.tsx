import type { ReactNode } from 'react'
import clsx from 'clsx'

/** The one page grid every section aligns to. */
export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('mx-auto w-full max-w-[1200px] px-4 md:px-6', className)}>{children}</div>
}

export function SectionHeader({ title, action, sub }: { title: string; action?: ReactNode; sub?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[20px] font-semibold tracking-[-0.01em] md:text-[22px]">{title}</h2>
        {sub && <p className="mt-1 text-[13px] text-text-2">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

export function CategoryTag({ children }: { children: ReactNode }) {
  return <span className="text-[12px] font-medium text-text-2">{children}</span>
}

/** Status chip: neutral unless the meaning is YES/NO. */
export function Status({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'yes' | 'no' }) {
  return (
    <span className={clsx('rounded px-1.5 py-0.5 text-[11px] font-medium',
      tone === 'yes' ? 'bg-yes-soft text-yes' : tone === 'no' ? 'bg-no-soft text-no' : 'bg-elevated text-text-2')}>
      {children}
    </span>
  )
}

/** YES share of a thin split bar; the rest is NO. Flat colors, no glow. */
export function ProbabilityBar({ yes, className }: { yes: number; className?: string }) {
  const p = Math.max(0, Math.min(100, yes))
  return (
    <div className={clsx('flex h-1.5 w-full overflow-hidden rounded-full bg-no/70', className)} role="img" aria-label={`${p}% yes`}>
      <div className="bar-in h-full rounded-r-full bg-yes" style={{ width: `${p}%` }} />
    </div>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('rounded-xl border border-border bg-card', className)}>{children}</div>
}

/** Compact statistic: large number, small label. */
export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div>
      <p className="num text-[24px] font-bold leading-none tracking-[-0.01em] md:text-[28px]">{value}</p>
      <p className="mt-1.5 text-[12px] text-text-2">{label}</p>
    </div>
  )
}

export const buttonPrimary = 'inline-flex items-center justify-center rounded-lg bg-text px-4 py-2.5 text-[14px] font-semibold text-bg transition-colors hover:bg-white active:scale-[.98] disabled:opacity-50'
export const buttonSecondary = 'inline-flex items-center justify-center rounded-lg border border-border px-4 py-2.5 text-[14px] font-medium text-text transition-colors hover:border-border-hover hover:bg-elevated active:scale-[.98] disabled:opacity-50'
export const inputBase = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-[14px] text-text placeholder:text-muted focus:border-border-hover focus:outline-none'
