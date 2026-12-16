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
      tone === 'yes' ? 'bg-yes text-on-yes' : tone === 'no' ? 'bg-no text-on-no' : 'bg-elevated text-text-2')}>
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
export const chipCount = (active: boolean) => clsx('num text-[11px]', active ? 'text-brand' : 'text-muted')

export const buttonPrimary = 'inline-flex cursor-pointer items-center justify-center rounded-lg bg-[linear-gradient(180deg,#3b7bff,#2563eb)] px-4 py-2.5 text-[14px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25)] transition-[filter,transform] hover:brightness-110 active:scale-[.98] disabled:opacity-50'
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
export type OutcomeTone = Tone | 'blue' | 'cyan' | 'violet'

/** Bar fill, glow, number and button colors per outcome tone. Buy is always colored, not only on hover. */
export const TONES: Record<string, { fill: string; glow: string; num: string; btn: string }> = {
  yes: { fill: 'bg-[linear-gradient(90deg,#0bbf58,#18ec75)]', glow: 'rgb(24 236 117 / 0.8)', num: 'text-yes', btn: 'bg-yes text-on-yes shadow-[0_6px_16px_-6px_rgb(24_236_117/0.8)] hover:brightness-110' },
  no: { fill: 'bg-[linear-gradient(90deg,#e0102e,#ff2e48)]', glow: 'rgb(255 46 72 / 0.8)', num: 'text-no', btn: 'bg-no text-on-no shadow-[0_6px_16px_-6px_rgb(255_46_72/0.8)] hover:brightness-110' },
  blue: { fill: 'bg-[linear-gradient(90deg,#1f5fe0,#5ea2ff)]', glow: 'rgb(94 162 255 / 0.75)', num: 'text-brand', btn: 'bg-brand text-[#04112b] shadow-[0_6px_16px_-6px_rgb(94_162_255/0.8)] hover:brightness-110' },
  cyan: { fill: 'bg-[linear-gradient(90deg,#0b97b8,#2ed3f0)]', glow: 'rgb(46 211 240 / 0.7)', num: 'text-cyan', btn: 'bg-cyan text-[#021a20] shadow-[0_6px_16px_-6px_rgb(46_211_240/0.8)] hover:brightness-110' },
  violet: { fill: 'bg-[linear-gradient(90deg,#6c4fe0,#a98bff)]', glow: 'rgb(169 139 255 / 0.7)', num: 'text-violet', btn: 'bg-violet text-[#120731] shadow-[0_6px_16px_-6px_rgb(169_139_255/0.8)] hover:brightness-110' },
  neutral: { fill: 'bg-[linear-gradient(90deg,#1f5fe0,#5ea2ff)]', glow: 'rgb(94 162 255 / 0.75)', num: 'text-text', btn: 'bg-brand text-[#04112b] shadow-[0_6px_16px_-6px_rgb(94_162_255/0.8)] hover:brightness-110' },
}

export function OutcomeRow({ label, pct, tone = 'neutral', onBuy, won, lost, closed, lead }: {
  label: ReactNode; pct: number; tone?: OutcomeTone; onBuy?: () => void; won?: boolean; lost?: boolean; closed?: boolean; lead?: boolean
}) {
  const p = Math.max(0, Math.min(100, Math.round(pct)))
  const t = TONES[tone] ?? TONES.neutral
  return (
    <div className={clsx('grid grid-cols-[1fr_52px_80px] items-center gap-3', lost && 'opacity-55')}>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className={clsx('min-w-0 break-words text-[14px] leading-snug', lead ? 'font-semibold text-text' : 'font-medium text-text-2')}>{label}</span>
          {won && <span className="shrink-0 rounded bg-yes px-1.5 text-[11px] font-bold text-on-yes">Won</span>}
        </div>
        <div className="prob-track mt-2 h-2 w-full overflow-hidden rounded-full" aria-hidden>
          <div className={clsx('prob-fill bar-in h-full rounded-full', t.fill)} style={{ width: `${Math.max(p, 2)}%`, ['--glow' as string]: t.glow }} />
        </div>
      </div>
      <span className={clsx('num text-right text-[19px] font-bold leading-none', t.num)}>{p}%</span>
      {onBuy && !closed ? (
        <button type="button" onClick={onBuy} aria-label={`Buy ${typeof label === 'string' ? label : 'this outcome'} at ${p} cents a share`}
          title="Price of one share in tUSD cents. A share pays 1 tUSD if this outcome happens."
          className={clsx('num relative z-10 h-9 cursor-pointer rounded-lg text-[13px] font-bold transition-[filter,transform] duration-150 active:scale-95', t.btn)}>
          Buy {p}¢
        </button>
      ) : (
        <span className="num text-right text-[13px] font-medium text-text-2">{p}¢</span>
      )}
    </div>
  )
}
