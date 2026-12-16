import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import { outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { cents, compact } from '../lib/format'
import { MarketCard } from '../components/MarketCard'
import { CATEGORIES, CATEGORY_COLOR, categoryOf } from '../lib/categories'
import { MatchCard } from '../components/MatchCard'
import { LiveTrades } from '../components/LiveTrades'
import { QuickTrade, type Pick } from '../components/QuickTrade'
import { crestFor, groupEvents, outcomeKind } from '../lib/groups'
import { SplitFlap } from '../components/SplitFlap'

type Sort = 'trending' | 'closing' | 'new'

function Board({ markets }: { markets: Market[] }) {
  return (
    <section aria-label="Calls on the board" className="overflow-hidden rounded-2xl bg-board text-paper shadow-2xl ring-1 ring-board-edge">
      <div className="flex items-center justify-between border-b border-board-edge px-4 py-3">
        <h2 className="display text-2xl text-amber">The board</h2>
        <span className="flex items-center gap-1.5 text-xs text-paper/60"><span className="h-2 w-2 animate-pulse rounded-full bg-yes" />Live from Stellar testnet</span>
      </div>
      <ul>
        {markets.map((m) => {
          const parts = m.group ? m.group.split('|') : []
          const kind = m.group ? outcomeKind(m) : null
          const team = kind === 'home' ? parts[2] : kind === 'away' ? parts[3] : ''
          const crest = team ? crestFor(team) : ''
          return (
            <li key={String(m.id)} className="border-b border-board-edge/60 last:border-0">
              <Link to={`/m/${m.id}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-2.5 hover:bg-board-edge/50">
                {crest
                  ? <img src={crest} alt="" className="h-6 w-6 object-contain" />
                  : <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORY_COLOR[categoryOf(m)] ?? '#ffc53d' }} />}
                <span className="line-clamp-2 text-sm font-medium leading-snug">{m.question}</span>
                <SplitFlap value={cents(priceYesBps(m))} size="sm" suffix="" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** A varied board: the most-traded open market from each category, then by volume. */
function pickBoard(open: Market[]): Market[] {
  const byVol = [...open].sort((a, b) => Number(b.volume - a.volume) || Number(a.close_time - b.close_time))
  const seen = new Set<string>()
  const first: Market[] = []
  for (const m of byVol) {
    const k = m.group ? `${categoryOf(m)}:${m.group.split('|')[0]}` : categoryOf(m)
    if (!seen.has(k)) { seen.add(k); first.push(m) }
  }
  const rest = byVol.filter((m) => !first.includes(m))
  return [...first, ...rest].slice(0, 6)
}

export function Home() {
  const { markets, marketsError, now } = useApp()
  const [cat, setCat] = useState<string>('All')
  const [sort, setSort] = useState<Sort>('trending')
  const [q, setQ] = useState('')
  const [pick, setPick] = useState<Pick | null>(null)
  const navigate = useNavigate()

  const open = useMemo(() => (markets ?? []).filter((m) => !outcomeOf(m) && Number(m.close_time) * 1000 > now), [markets, now])
  const board = useMemo(() => pickBoard(open), [open])

  const list = useMemo(() => {
    // Match markets are shown as match cards (above and on /sports).
    let xs = (markets ?? []).filter((m) => !m.group)
    if (cat !== 'All') xs = xs.filter((m) => categoryOf(m) === cat)
    if (q.trim()) xs = xs.filter((m) => m.question.toLowerCase().includes(q.trim().toLowerCase()))
    const isOpen = (m: Market) => !outcomeOf(m) && Number(m.close_time) * 1000 > now
    const sorted = [...xs]
    if (sort === 'trending') sorted.sort((a, b) => Number(b.volume - a.volume))
    if (sort === 'closing') sorted.sort((a, b) => Number(a.close_time - b.close_time))
    if (sort === 'new') sorted.sort((a, b) => Number(b.id - a.id))
    return [...sorted.filter(isOpen), ...sorted.filter((m) => !isOpen(m))]
  }, [markets, cat, q, sort, now])

  const matches = useMemo(() => groupEvents(markets ?? []).filter((e) => !e.resolved && e.kickoff * 1000 > now)
    .sort((a, b) => a.kickoff - b.kickoff).slice(0, 6), [markets, now])

  const catCounts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const m of open) c[categoryOf(m)] = (c[categoryOf(m)] ?? 0) + 1
    return c
  }, [open])

  const totalVolume = (markets ?? []).reduce((s, m) => s + m.volume, 0n)
  const creatorFees = (markets ?? []).reduce((s, m) => s + m.creator_fees, 0n)

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      <section className="grid items-stretch gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-sports via-stellar to-culture p-7 text-paper shadow-xl md:p-9">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-amber/30 blur-3xl" />
          <h1 className="display relative text-5xl md:text-6xl">Call it before it happens.</h1>
          <p className="relative mt-3 max-w-md text-lg text-paper/90">Trade on football, the NBA, crypto prices and more. Open your own market and earn 1% of every trade on it.</p>
          <div className="relative mt-6 flex flex-wrap gap-3">
            <Link to="/sports" className="rounded-full bg-paper px-5 py-2.5 font-semibold text-ink shadow hover:brightness-95">Call a match</Link>
            <Link to="/create" className="rounded-full bg-ink/25 px-5 py-2.5 font-semibold text-paper ring-1 ring-paper/40 hover:bg-ink/35">Open a market</Link>
          </div>
          <dl className="relative mt-8 grid grid-cols-3 gap-3 text-paper">
            <div><dt className="text-xs text-paper/75">Markets</dt><dd className="num text-2xl font-bold">{markets?.length ?? '…'}</dd></div>
            <div><dt className="text-xs text-paper/75">tUSD traded</dt><dd className="num text-2xl font-bold">{compact(totalVolume)}</dd></div>
            <div><dt className="text-xs text-paper/75">Paid to creators</dt><dd className="num text-2xl font-bold">{compact(creatorFees)}</dd></div>
          </dl>
        </div>
        {markets === null ? <div className="h-80 animate-pulse rounded-2xl bg-board/90" /> : board.length > 0 ? <Board markets={board} /> : null}
      </section>

      {markets && <LiveTrades markets={markets} />}

      <nav aria-label="Browse by category" className="grid grid-cols-3 gap-3 md:grid-cols-6">
        {CATEGORIES.map((c) => (
          <button key={c} onClick={() => (c === 'Sports' ? navigate('/sports') : setCat(c))}
            className="rounded-2xl p-3 text-left text-paper shadow-md transition-transform hover:-translate-y-0.5"
            style={{ background: `linear-gradient(140deg, ${CATEGORY_COLOR[c]}, ${CATEGORY_COLOR[c]}cc)` }}>
            <span className="block text-sm font-semibold">{c}</span>
            <span className="num block text-2xl font-bold">{catCounts[c] ?? 0}</span>
            <span className="block text-xs text-paper/80">open markets</span>
          </button>
        ))}
      </nav>

      {matches.length > 0 && (
        <section aria-label="Upcoming matches">
          <div className="mb-3 flex items-end justify-between">
            <h2 className="display text-3xl">Kicking off soon</h2>
            <Link to="/sports" className="text-sm font-semibold text-sports hover:underline">All matches</Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {matches.map((e) => <MatchCard key={e.key} ev={e} onPick={setPick} />)}
          </div>
        </section>
      )}

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Categories">
          {['All', ...CATEGORIES].map((c) => (
            <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)}
              className={clsx('whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors', cat === c ? 'text-paper' : 'bg-paper text-ink-soft ring-1 ring-line hover:text-ink')}
              style={cat === c ? { background: CATEGORY_COLOR[c] ?? '#12153a' } : undefined}>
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
      <QuickTrade pick={pick} onClose={() => setPick(null)} />
    </div>
  )
}
