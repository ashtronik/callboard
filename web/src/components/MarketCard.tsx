import { displayQuestion } from '../lib/groups'
import { Link } from 'react-router-dom'
import { outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { compact, timeLeft } from '../lib/format'
import { categoryOf } from '../lib/categories'
import { useApp } from '../state'
import { OutcomeHead, OutcomeRow, Status } from './ui'
import { CategoryIcon } from './icons'
import { assetOf, crestOfMarket } from './HomeParts'

/**
 * A binary market. Reading order: question → YES and NO, each with its
 * chance and share price → volume and time left. The whole card opens the
 * market; the Buy buttons open a quick trade instead.
 */
export function MarketCard({ m, onPick }: { m: Market; onPick?: (m: Market, yes: boolean) => void }) {
  const { now } = useApp()
  const p = Math.round(priceYesBps(m) / 100)
  const outcome = outcomeOf(m)
  const closed = !!outcome || Number(m.close_time) * 1000 <= now
  const buy = onPick && !closed ? (yes: boolean) => () => onPick(m, yes) : undefined
  return (
    <article className="lift group relative flex flex-col gap-4 overflow-hidden rounded-2xl border border-border bg-card p-5">
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,#18ec75,#5ea2ff,#ff2e48,transparent)] opacity-60" />
      <header className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <CategoryIcon category={categoryOf(m)} img={crestOfMarket(m) || undefined} asset={assetOf(m)} size={34} />
          <span className="truncate text-[12px] font-medium text-text-2">{categoryOf(m)}{m.kind.tag === 'Price' && ' · Oracle settled'}</span>
        </span>
        {outcome
          ? <Status tone={outcome === 'Yes' ? 'yes' : outcome === 'No' ? 'no' : 'neutral'}>Resolved {outcome}</Status>
          : closed ? <Status>Awaiting result</Status> : null}
      </header>
      <h3 className="line-clamp-3 text-[16px] font-semibold leading-snug md:text-[17px]">
        <Link to={`/m/${m.id}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none group-focus-within:underline">{displayQuestion(m)}</Link>
      </h3>
      <div className="mt-auto space-y-2.5">
        <OutcomeHead />
        <OutcomeRow label="Yes" pct={p} tone="yes" lead={p >= 50} onBuy={buy?.(true)} closed={closed} won={outcome === 'Yes'} lost={outcome === 'No'} />
        <OutcomeRow label="No" pct={100 - p} tone="no" lead={p < 50} onBuy={buy?.(false)} closed={closed} won={outcome === 'No'} lost={outcome === 'Yes'} />
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-border pt-3 text-[12px] text-text-2">
        <span className="num">{compact(m.volume)} tUSD vol · {m.trades} {m.trades === 1 ? 'trade' : 'trades'}</span>
        <span className="shrink-0">{outcome ? 'Closed' : timeLeft(m.close_time, now)}</span>
      </footer>
    </article>
  )
}
