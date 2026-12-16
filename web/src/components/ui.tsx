import type { ReactNode } from 'react'
import clsx from 'clsx'

/** The one page grid every section aligns to. */
export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('mx-auto w-full max-w-[1200px] px-4 md:px-6', className)}>{children}</div>
}

/** Page title + optional one-line intro. One size everywhere. */
export function PageTitle({ title, sub, className }: { title: string; sub?: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <h1 className="display text-[30px] md:text-[38px]">{title}</h1>
      {sub && <p className="mt-2 max-w-[62ch] text-[15px] text-text-2">{sub}</p>}
    </div>
  )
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
    <span className={clsx('rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
      tone === 'yes' ? 'bg-yes-soft text-yes' : tone === 'no' ? 'bg-no-soft text-no' : 'bg-elevated text-text-2')}>
      {children}
    </span>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('rounded-xl border border-border bg-card', className)}>{children}</div>
}

/** Compact statistic: large number, small label. */
export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div>
      <p className="num text-[22px] font-bold leading-none tracking-[-0.01em] md:text-[26px]">{value}</p>
      <p className="mt-1.5 text-[12px] text-text-2">{label}</p>
    </div>
  )
}

/**
 * One selected-state language for every filter, tab and nav item:
 * selected = soft blue fill + blue text; idle = plain text.
 */
export function chip(active: boolean, className?: string) {
  return clsx(
    'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition-colors',
    active ? 'border-brand/25 bg-brand-soft text-brand' : 'border-transparent text-text-2 hover:bg-elevated hover:text-text',
    className,
  )
}
export const chipCount = (active: boolean) => clsx('num text-[11px]', active ? 'text-brand/70' : 'text-muted')

export const buttonPrimary = 'inline-flex items-center justify-center rounded-lg bg-brand-strong px-4 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-brand-hover active:scale-[.98] disabled:opacity-50'
export const buttonSecondary = 'inline-flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-2.5 text-[14px] font-medium text-text transition-colors hover:border-border-hover hover:bg-elevated active:scale-[.98] disabled:opacity-50'
export const buttonSmall = 'inline-flex items-center justify-center rounded-md border border-border bg-surface px-3 py-1.5 text-[13px] font-medium text-text transition-colors hover:border-border-hover hover:bg-elevated disabled:opacity-50'
export const inputBase = 'w-full rounded-lg border border-border bg-surface px-3 py-2 text-[14px] text-text placeholder:text-muted focus:border-brand focus:outline-none'

export type Tone = 'yes' | 'no' | 'neutral'

/** Column labels above a list of outcomes, so the % and the ¢ price are never ambiguous. */
export function OutcomeHead() {
  return (
    <div className="grid grid-cols-[1fr_48px_76px] items-end gap-2.5 text-[11px] font-medium text-muted">
      <span>Outcome</span>
      <span className="text-right">Chance</span>
      <span className="text-right">Price / share</span>
    </div>
  )
}

/**
 * One outcome: its name, a bar for its probability, the probability, and the
 * price to buy one share (a share pays 1 tUSD if this outcome happens).
 */
export function OutcomeRow({ label, pct, tone = 'neutral', onBuy, won, lost, closed }: {
  label: ReactNode; pct: number; tone?: Tone; onBuy?: () => void; won?: boolean; lost?: boolean; closed?: boolean
}) {
  const p = Math.max(0, Math.min(100, Math.round(pct)))
  const bar = tone === 'yes' ? 'bg-yes-bar' : tone === 'no' ? 'bg-no-bar' : 'bg-[#5d6c8a]'
  const btn = tone === 'yes'
    ? 'bg-yes-soft text-yes hover:bg-yes-strong hover:text-white'
    : tone === 'no'
      ? 'bg-no-soft text-no hover:bg-no-strong hover:text-white'
      : 'bg-elevated text-text hover:bg-brand-strong hover:text-white'
  return (
    <div className={clsx('grid grid-cols-[1fr_48px_76px] items-center gap-2.5', lost && 'opacity-60')}>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="min-w-0 break-words text-[14px] font-medium leading-snug">{label}</span>
          {won && <span className="shrink-0 rounded bg-yes-soft px-1.5 text-[11px] font-semibold text-yes">Won</span>}
        </div>
        <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-elevated" aria-hidden>
          <div className={clsx('bar-in h-full rounded-full', bar)} style={{ width: `${p}%` }} />
        </div>
      </div>
      <span className="num text-right text-[18px] font-bold leading-none">{p}%</span>
      {onBuy && !closed ? (
        <button type="button" onClick={onBuy} aria-label={`Buy ${typeof label === 'string' ? label : 'this outcome'} at ${p} cents a share`}
          title="Price of one share in tUSD cents. A share pays 1 tUSD if this outcome happens."
          className={clsx('num relative z-10 h-8 rounded-md text-[13px] font-semibold transition-colors', btn)}>
          Buy {p}¢
        </button>
      ) : (
        <span className="num text-right text-[13px] font-medium text-text-2">{p}¢</span>
      )}
    </div>
  )
}
