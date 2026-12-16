import { displayQuestion } from '../lib/groups'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import { outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { compact, timeLeft, tusd } from '../lib/format'
import { CATEGORIES, categoryOf } from '../lib/categories'
import { crestFor, groupEvents, outcomeKind } from '../lib/groups'
import { MarketCard } from '../components/MarketCard'
import { MatchCard } from '../components/MatchCard'
import { LiveTrades } from '../components/LiveTrades'
import { QuickTrade, type Pick } from '../components/QuickTrade'
import { Container, SectionHeader, Stat, buttonPrimary, buttonSecondary, chip, chipCount, inputBase } from '../components/ui'

type Sort = 'trending' | 'closing' | 'new'

function crestOfMarket(m: Market) {
  if (!m.group) return ''
  const [, , home, away] = m.group.split('|')
  const k = outcomeKind(m)
  return k === 'home' ? crestFor(home) : k === 'away' ? crestFor(away) : ''
}

/** Both sides of a binary market, side by side: what YES and NO cost now. */
function YesNo({ m }: { m: Market }) {
  const p = Math.round(priceYesBps(m) / 100)
  return (
    <span className="grid shrink-0 grid-cols-2 gap-1.5 text-center" aria-label={`Yes ${p}%, No ${100 - p}%`}>
      <span className="w-[58px] rounded-md bg-yes-soft px-1.5 py-1"><span className="block text-[10px] font-semibold text-yes">YES</span><span className="num block text-[15px] font-bold leading-tight">{p}%</span></span>
      <span className="w-[58px] rounded-md bg-no-soft px-1.5 py-1"><span className="block text-[10px] font-semibold text-no">NO</span><span className="num block text-[15px] font-bold leading-tight">{100 - p}%</span></span>
    </span>
  )
}

/** The live board: the most-traded open call per category. */
function Board({ markets }: { markets: Market[] }) {
  const { now } = useApp()
  return (
    <section aria-label="Live board" className="rounded-xl border border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-[14px] font-semibold">Live board</h2>
        <span className="flex items-center gap-1.5 text-[12px] text-text-2"><span className="h-1.5 w-1.5 rounded-full bg-yes-bar" />Most traded now · Stellar testnet</span>
      </div>
      <ul className="divide-y divide-border">
        {markets.map((m) => {
          const crest = crestOfMarket(m)
          return (
            <li key={String(m.id)}>
              <Link to={`/m/${m.id}`} className="grid grid-cols-[1fr_auto] items-center gap-4 px-4 py-3 transition-colors hover:bg-bg">
                <span className="min-w-0">
                  <span className="mb-0.5 flex items-center gap-1.5 text-[12px] text-text-2">
                    {crest && <img src={crest} alt="" className="h-3.5 w-3.5 object-contain" />}
                    <span>{categoryOf(m)}</span><span aria-hidden>·</span><span>{timeLeft(m.close_time, now)}</span>
                  </span>
                  <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{displayQuestion(m)}</span>
                </span>
                <YesNo m={m} />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function pickBoard(open: Market[]): Market[] {
  const byVol = [...open].sort((a, b) => Number(b.volume - a.volume) || Number(a.close_time - b.close_time))
  const seen = new Set<string>()
  const first: Market[] = []
  for (const m of byVol) {
    const k = m.group ? `${categoryOf(m)}:${m.group.split('|')[0]}` : categoryOf(m)
    if (!seen.has(k)) { seen.add(k); first.push(m) }
  }
  return [...first, ...byVol.filter((m) => !first.includes(m))].slice(0, 6)
}

export function Home() {
  const { markets, marketsError, now, address, balance } = useApp()
  const [params, setParams] = useSearchParams()
  const cat = params.get('c') ?? 'All'
  const q = params.get('q') ?? ''
  const [sort, setSort] = useState<Sort>('trending')
  const [pick, setPick] = useState<Pick | null>(null)

  const setCat = (c: string) => { const p = new URLSearchParams(params); if (c === 'All') p.delete('c'); else p.set('c', c); setParams(p, { replace: true }) }
  const setQ = (v: string) => { const p = new URLSearchParams(params); if (v) p.set('q', v); else p.delete('q'); setParams(p, { replace: true }) }

  const isOpen = (m: Market) => !outcomeOf(m) && Number(m.close_time) * 1000 > now
  const open = useMemo(() => (markets ?? []).filter(isOpen), [markets, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const board = useMemo(() => pickBoard(open), [open])
  const matches = useMemo(() => groupEvents(open).sort((a, b) => a.kickoff - b.kickoff).slice(0, 3), [open])
  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const m of open) c[categoryOf(m)] = (c[categoryOf(m)] ?? 0) + 1
    return c
  }, [open])

  const list = useMemo(() => {
    // Match markets appear as match cards; the grid shows everything else.
    let xs = (markets ?? []).filter((m) => !m.group)
    if (cat !== 'All') xs = xs.filter((m) => categoryOf(m) === cat)
    if (q.trim()) {
      const needle = q.trim().toLowerCase()
      xs = (markets ?? []).filter((m) => (m.question + ' ' + displayQuestion(m)).toLowerCase().includes(needle) && (cat === 'All' || categoryOf(m) === cat))
    }
    const sorted = [...xs]
    if (sort === 'trending') sorted.sort((a, b) => Number(b.volume - a.volume) || Number(a.close_time - b.close_time))
    if (sort === 'closing') sorted.sort((a, b) => Number(a.close_time - b.close_time))
    if (sort === 'new') sorted.sort((a, b) => Number(b.id - a.id))
    return [...sorted.filter(isOpen), ...sorted.filter((m) => !isOpen(m))]
  }, [markets, cat, q, sort, now]) // eslint-disable-line react-hooks/exhaustive-deps

  const totalVolume = (markets ?? []).reduce((s, m) => s + m.volume, 0n)
  const creatorFees = (markets ?? []).reduce((s, m) => s + m.creator_fees, 0n)
  const onPickMarket = (m: Market, yes: boolean) => setPick({ m, yes, title: displayQuestion(m) })

  return (
    <div className="page-in">
      <Container className="grid gap-8 pb-10 pt-10 md:pt-14 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
        <section className="flex flex-col justify-between gap-10">
          <div>
            <h1 className="display text-[34px] md:text-[42px]">Call it before it happens.</h1>
            <p className="mt-4 max-w-[52ch] text-[15px] text-text-2 md:text-[16px]">
              Trade on politics, sports, crypto, AI and more on Stellar. Every market opens at an evidence-based estimate, then trading sets the price. Open a market and earn 1% of every trade on it.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#markets" className={buttonPrimary}>Explore markets</a>
              <Link to="/create" className={buttonSecondary}>Open a market</Link>
            </div>
          </div>
          {address && (
            <Link to="/portfolio" className="group flex items-center justify-between gap-4 rounded-xl border border-border bg-surface px-4 py-3 transition-colors hover:border-brand/60">
              <span>
                <span className="block text-[12px] text-text-2">Your cash</span>
                <span className="num text-[20px] font-semibold">{balance === null ? '…' : tusd(balance)} <span className="text-[13px] font-medium text-text-2">tUSD</span></span>
              </span>
              <span className="text-[13px] font-semibold text-brand group-hover:underline">Positions and P/L →</span>
            </Link>
          )}
          <div className="grid grid-cols-3 gap-6 border-t border-border pt-6">
            <Stat value={markets?.length ?? '…'} label="Markets" />
            <Stat value={compact(totalVolume)} label="tUSD traded" />
            <Stat value={compact(creatorFees)} label="Paid to creators" />
          </div>
        </section>
        {markets === null ? <div className="h-[372px] animate-pulse rounded-xl bg-surface" /> : board.length > 0 && <Board markets={board} />}
      </Container>

      <div id="markets" className="z-30 border-y border-border bg-bg/95 backdrop-blur md:sticky md:top-14">
        <Container className="flex flex-col gap-2.5 py-2.5 xl:flex-row xl:items-center">
          <div className="no-scrollbar -mx-4 flex min-w-0 gap-1.5 overflow-x-auto px-4 xl:mx-0 xl:flex-1 xl:px-0" role="tablist" aria-label="Categories">
            {['All', ...CATEGORIES].map((c) => (
              <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)} className={chip(cat === c)}>
                {c}
                {c !== 'All' && counts[c] ? <span className={chipCount(cat === c)}>{counts[c]}</span> : null}
              </button>
            ))}
          </div>
          <div className="flex gap-2 xl:ml-auto">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search markets"
              className={clsx(inputBase, 'h-8 py-0 text-[13px] sm:max-w-72 xl:w-52')} />
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort"
              className="h-8 rounded-lg border border-border bg-surface px-2 text-[13px] text-text">
              <option value="trending">Most traded</option>
              <option value="closing">Closing soon</option>
              <option value="new">Newest</option>
            </select>
          </div>
        </Container>
      </div>

      <Container className="space-y-14 pt-10">
        {(cat === 'All' || cat === 'Sports') && !q && matches.length > 0 && (
          <section aria-label="Upcoming matches">
            <SectionHeader title="Kicking off soon" sub="Real fixtures, settled from public results" action={<Link to="/sports" className="text-[13px] font-medium text-text-2 hover:text-text">All matches</Link>} />
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {matches.map((e) => <MatchCard key={e.key} ev={e} onPick={setPick} />)}
            </div>
          </section>
        )}

        <section aria-label="Markets">
          <SectionHeader title={q ? `Results for “${q}”` : cat === 'All' ? 'All markets' : cat} sub={cat === 'Sports' && !q ? 'Single markets. Match markets are on the Sports page.' : undefined} />
          {marketsError && <p className="mb-4 text-[13px] text-no">{marketsError}</p>}
          {markets === null ? (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[292px] animate-pulse rounded-xl bg-card" />)}</div>
          ) : list.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center">
              <p className="font-semibold">No {cat === 'All' ? '' : `${cat} `}markets yet.</p>
              <p className="mt-1 text-[14px] text-text-2">Open the first one and earn 1% of every trade on it.</p>
              <Link to="/create" className={clsx(buttonPrimary, 'mt-5')}>Open a market</Link>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {list.map((m) => <MarketCard key={String(m.id)} m={m} onPick={onPickMarket} />)}
            </div>
          )}
        </section>

        {markets && <LiveTrades markets={markets} />}
      </Container>
      <QuickTrade pick={pick} onClose={() => setPick(null)} />
    </div>
  )
}
