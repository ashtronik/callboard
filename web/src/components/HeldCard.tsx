// What somebody holds on one match: what it is worth, or how it ended.
import clsx from 'clsx'
import { tusdSigned } from '../lib/format'
import { rowOf, type Held } from '../lib/held'
import { linesOf } from '../lib/heldWords'
import type { HeldLine } from '../lib/heldWords'
import type { Match } from '../lib/bets'
import type { ReactNode } from 'react'
import { IconWallet } from './icons'

/** Up or down, never shown as "+0.00". */
export function Change({ units }: { units: bigint | null }) {
  const size = units === null ? 0n : units < 0n ? -units : units
  if (units === null || size < 100_000n) return null
  return <span className={clsx('num text-[13px] font-semibold', units > 0n ? 'text-yes' : 'text-no')}>{tusdSigned(units)}</span>
}

/** A held bet as three short lines. */
export function LineText({ line: l, title }: { line: Pick<HeldLine, 'title' | 'main' | 'change' | 'sub'>; title?: ReactNode }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="break-words text-[14px] font-semibold leading-snug">{title ?? l.title}</p>
      <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[14px]"><span className="num">{l.main}</span><Change units={l.change} /></p>
      <p className="num text-[12.5px] text-text-2">{l.sub}</p>
    </div>
  )
}

export function HeldCard({ held, down, match, atOf, now, onSell }: {
  held: Held[]; down: boolean; match: Match; atOf: (pick: string) => number; now: number; onSell: (pick: string, yes: boolean) => void
}) {
  const lines = held.flatMap((h) => linesOf(rowOf(h, match, atOf(h.pick!), now), now).map((l) => ({ ...l, key: `${h.id} ${l.yes}`, pick: h.pick! })))
  if (!lines.length && !down) return null
  return (
    <section aria-label="Your bets on this match" className="rounded-xl border border-border bg-surface">
      <h2 className="flex items-center gap-2 border-b border-border px-5 py-2.5 text-[13px] font-semibold text-text-2 md:px-4">
        <IconWallet size={15} className="shrink-0 text-brand" />Your bets on this match
      </h2>
      {!lines.length && <p role="status" className="px-5 py-3 text-[14px] text-text-2 md:px-4">Your bets can’t be read right now. We keep trying.</p>}
      <ul className="divide-y divide-border">
        {lines.map((l) => (
          <li key={l.key} className="flex items-center gap-3 px-5 py-3 md:px-4">
            <LineText line={l} />
            {l.sell && (
              <button type="button" onClick={() => onSell(l.pick, l.yes)} aria-label={`Sell ${l.title}`}
                className="h-9 shrink-0 cursor-pointer rounded-lg bg-brand-strong px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-hover">Sell</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
