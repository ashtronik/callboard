import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import { outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { cents, compact, timeLeft } from '../lib/format'
import { CATEGORIES, MarketCard, categoryOf } from '../components/MarketCard'
import { SplitFlap } from '../components/SplitFlap'

type Sort = 'trending' | 'closing' | 'new'

function Board({ markets }: { markets: Market[] }) {
  return (
    <section aria-label="Most traded markets" className="overflow-hidden rounded-2xl bg-board text-paper shadow-xl">
      <div className="flex items-center justify-between border-b border-board-edge px-5 py-3">
        <h1 className="display text-3xl text-amber md:text-4xl">Today’s calls</h1>
        <span className="text-sm text-paper/60">Prices update as people trade</span>
      </div>
      <ul>
        {markets.map((m) => (
          <li key={String(m.id)} className="border-b border-board-edge/60 last:border-0">
            <Link to={`/m/${m.id}`} className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-3 hover:bg-board-edge/50 md:grid-cols-[110px_1fr_auto_120px]">
              <span className="hidden text-sm text-paper/60 md:block">{categoryOf(m)}</span>
              <span className="font-medium leading-snug">{m.question}</span>
              <SplitFlap value={cents(priceYesBps(m))} size="md" suffix="" />
              <span className="hidden text-right text-sm text-paper/60 md:block">{timeLeft(m.close_time)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Home() {
  const { markets, marketsError } = useApp()
  const [cat, setCat] = useState<string>('All')
  const [sort, setSort] = useState<Sort>('trending')
  const [q, setQ] = useState('')

  const open = useMemo(() => (markets ?? []).filter((m) => !outcomeOf(m) && Number(m.close_time) * 1000 > Date.now()), [markets])
  const board = useMemo(() => [...open].sort((a, b) => Number(b.volume - a.volume)).slice(0, 6), [open])

  const list = useMemo(() => {
    let xs = markets ?? []
    if (cat !== 'All') xs = xs.filter((m) => categoryOf(m) === cat)
    if (q.trim()) xs = xs.filter((m) => m.question.toLowerCase().includes(q.trim().toLowerCase()))
    const isOpen = (m: Market) => !outcomeOf(m) && Number(m.close_time) * 1000 > Date.now()
    const sorted = [...xs]
    if (sort === 'trending') sorted.sort((a, b) => Number(b.volume - a.volume))
    if (sort === 'closing') sorted.sort((a, b) => Number(a.close_time - b.close_time))
    if (sort === 'new') sorted.sort((a, b) => Number(b.id - a.id))
    return [...sorted.filter(isOpen), ...sorted.filter((m) => !isOpen(m))]
  }, [markets, cat, q, sort])

  const totalVolume = (markets ?? []).reduce((s, m) => s + m.volume, 0n)
  const creatorFees = (markets ?? []).reduce((s, m) => s + m.creator_fees, 0n)

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      {markets === null ? (
        <div className="h-72 animate-pulse rounded-2xl bg-board/90" />
      ) : board.length > 0 ? (
        <Board markets={board} />
      ) : null}

      <div className="grid gap-3 text-sm text-ink-soft sm:grid-cols-3">
        <p><span className="num text-lg font-semibold text-ink">{markets?.length ?? '…'}</span> markets on the board</p>
        <p><span className="num text-lg font-semibold text-ink">{compact(totalVolume)}</span> tUSD traded</p>
        <p><span className="num text-lg font-semibold text-ink">{compact(creatorFees)}</span> tUSD paid to market creators</p>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Categories">
          {['All', ...CATEGORIES].map((c) => (
            <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)}
              className={clsx('whitespace-nowrap rounded-full px-3 py-1.5 text-sm', cat === c ? 'bg-ink text-paper' : 'bg-paper text-ink-soft ring-1 ring-line hover:text-ink')}>
              {c}
            </button>
          ))}
        </div>
        <div className="flex gap-2 md:ml-auto">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search markets"
            className="w-full rounded-md bg-paper px-3 py-1.5 text-sm ring-1 ring-line md:w-56" />
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort"
            className="rounded-md bg-paper px-2 py-1.5 text-sm ring-1 ring-line">
            <option value="trending">Most traded</option>
            <option value="closing">Closing soon</option>
            <option value="new">Newest</option>
          </select>
        </div>
      </div>

      {marketsError && <p className="text-sm text-no">{marketsError}</p>}
      {markets !== null && list.length === 0 && (
        <div className="rounded-xl bg-paper p-8 text-center ring-1 ring-line">
          <p className="font-semibold">No markets here yet.</p>
          <p className="mt-1 text-sm text-ink-soft">Open the first one and earn 1% of every trade on it.</p>
          <Link to="/create" className="mt-4 inline-block rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper">Open a market</Link>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((m) => <MarketCard key={String(m.id)} m={m} />)}
      </div>
    </div>
  )
}
