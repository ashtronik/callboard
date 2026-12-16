import { Link } from 'react-router-dom'
import { outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { compact, timeLeft } from '../lib/format'
import { categoryOf } from '../lib/categories'
import { useApp } from '../state'
import { CategoryTag, ProbabilityBar, Status } from './ui'

/**
 * A market as a trading instrument. Reading order:
 * category → question → probability → YES/NO → volume → time remaining.
 */
export function MarketCard({ m, onPick }: { m: Market; onPick?: (m: Market, yes: boolean) => void }) {
  const { now } = useApp()
  const p = Math.round(priceYesBps(m) / 100)
  const outcome = outcomeOf(m)
  const closed = Number(m.close_time) * 1000 <= now
  const pick = (yes: boolean) => (e: React.MouseEvent) => {
    if (!onPick || outcome || closed) return
    e.preventDefault()
    onPick(m, yes)
  }
  return (
    <Link to={`/m/${m.id}`}
      className="group flex flex-col gap-4 rounded-xl border border-border bg-card p-5 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-border-hover">
      <div className="flex items-center justify-between gap-2">
        <CategoryTag>{categoryOf(m)}</CategoryTag>
        {outcome
          ? <Status tone={outcome === 'Yes' ? 'yes' : outcome === 'No' ? 'no' : 'neutral'}>Resolved {outcome}</Status>
          : m.kind.tag === 'Price' ? <Status>Oracle settled</Status> : null}
      </div>
      <h3 className="line-clamp-2 min-h-[2.6em] text-[15px] font-semibold leading-snug md:text-[16px]">{m.question}</h3>
      <div>
        <div className="mb-2 flex items-baseline gap-2">
          <span className="num text-[26px] font-bold leading-none">{p}%</span>
          <span className="text-[12px] text-text-2">chance of yes</span>
        </div>
        <ProbabilityBar yes={p} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <span onClick={pick(true)} className="num rounded-lg bg-yes-soft py-2 text-center text-[13px] font-semibold text-yes transition-colors hover:bg-yes/20">Yes {p}¢</span>
        <span onClick={pick(false)} className="num rounded-lg bg-no-soft py-2 text-center text-[13px] font-semibold text-no transition-colors hover:bg-no/20">No {100 - p}¢</span>
      </div>
      <div className="flex items-center justify-between border-t border-border pt-3 text-[12px] text-text-2">
        <span className="num">{compact(m.volume)} tUSD traded</span>
        <span>{outcome ? 'Closed' : timeLeft(m.close_time, now)}</span>
      </div>
    </Link>
  )
}
