import { Link } from 'react-router-dom'
import { outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { cents, compact, timeLeft } from '../lib/format'
import { SplitFlap } from './SplitFlap'

export const CATEGORIES = ['Sports', 'Crypto', 'Stellar', 'Tech', 'Culture', 'World'] as const

export const CATEGORY_COLOR: Record<string, string> = {
  Sports: '#2f6bff', Crypto: '#ff8a00', Stellar: '#7b5cff', Tech: '#00b3a4', Culture: '#ff4f8b', World: '#1fa84f',
}

export function categoryOf(m: Market): string {
  return String(m.category)
}

export function MarketCard({ m }: { m: Market }) {
  const p = cents(priceYesBps(m))
  const outcome = outcomeOf(m)
  return (
    <Link to={`/m/${m.id}`}
      className="group flex flex-col justify-between gap-4 rounded-2xl bg-paper p-4 shadow-[0_1px_0_#dfe2f1,0_8px_24px_-12px_rgba(18,21,58,.18)] transition-transform hover:-translate-y-0.5">
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs text-ink-soft">
          <span className="rounded-full px-2 py-0.5 font-semibold text-paper" style={{ background: CATEGORY_COLOR[categoryOf(m)] ?? '#12153a' }}>{categoryOf(m)}</span>
          <span>{m.kind.tag === 'Price' ? 'Settles from oracles' : 'Community resolved'}</span>
        </div>
        <h3 className="text-[15px] font-semibold leading-snug group-hover:underline">{m.question}</h3>
      </div>
      <div className="flex items-end justify-between">
        {outcome ? (
          <span className={`rounded-md px-2 py-1 text-sm font-semibold ${outcome === 'Yes' ? 'bg-yes-soft text-yes' : outcome === 'No' ? 'bg-no-soft text-no' : 'bg-chalk text-ink-soft'}`}>
            Resolved {outcome}
          </span>
        ) : (
          <div className="flex items-center gap-2">
            <SplitFlap value={p} size="sm" />
            <span className="text-xs text-ink-soft">chance of yes</span>
          </div>
        )}
        <div className="text-right text-xs text-ink-soft">
          <div className="num">{compact(m.volume)} tUSD traded</div>
          <div>{outcome ? 'Closed' : timeLeft(m.close_time)}</div>
        </div>
      </div>
    </Link>
  )
}
