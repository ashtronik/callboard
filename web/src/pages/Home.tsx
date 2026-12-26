import { displayQuestion } from '../lib/groups'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import { outcomeOf, type Market } from '../lib/chain'
import { compact } from '../lib/format'
import { CATEGORIES, categoryOf } from '../lib/categories'
import { groupEvents } from '../lib/groups'
import { MarketCard } from '../components/MarketCard'
import { MatchCard } from '../components/OldMatchCard'
import { LiveTrades } from '../components/LiveTrades'
import { QuickTrade, type Pick } from '../components/QuickTrade'
import { HeroArt, MiniLeaderboard, PortfolioSnapshot, SectionTitle, TopPosition, TrendCard, flame, seeAll } from '../components/HomeParts'
import { IconArrowRight } from '../components/icons'
import { ScrollRow } from '../components/ScrollRow'
import { usePositions, useRecentTrades } from '../lib/recent'
import { Container, SectionHeader, buttonPrimary, buttonSecondary, chip, chipCount, inputBase } from '../components/ui'

type Sort = 'trending' | 'closing' | 'new'

/**
 * Markets whose price can be trusted on the front page: ones that opened at a
 * model estimate (snapshot on chain), hand-researched curated markets, and
 * user-created markets. Auto-generated match and price markets from before
 * the estimate engine opened at a fixed rule, so they are not featured.
 */
function trustedOdds(m: Market) {
  if (m.rules.includes('[callboard-estimate]')) return true
  return !(m.group || m.kind.tag === 'Price')
}

function pickBoard(open: Market[]): Market[] {
  const est = (m: Market) => (m.rules.includes('[callboard-estimate]') ? 1 : 0)
  const byVol = open.filter(trustedOdds).sort((a, b) => est(b) - est(a) || Number(b.volume - a.volume) || Number(a.close_time - b.close_time))
  const seen = new Set<string>()
  const first: Market[] = []
  for (const m of byVol) {
    const k = m.group ? `${categoryOf(m)}:${m.group.split('|')[0]}` : categoryOf(m)
    if (!seen.has(k)) { seen.add(k); first.push(m) }
  }
  return [...first, ...byVol.filter((m) => !first.includes(m))].slice(0, 6)
}

export function Home() {
  const { markets, marketsError, now, address } = useApp()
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
    if (sort === 'trending') sorted.sort((a, b) => Number(trustedOdds(b)) - Number(trustedOdds(a)) || Number(b.volume - a.volume) || Number(a.close_time - b.close_time))
    if (sort === 'closing') sorted.sort((a, b) => Number(a.close_time - b.close_time))
    if (sort === 'new') sorted.sort((a, b) => Number(b.id - a.id))
    return [...sorted.filter(isOpen), ...sorted.filter((m) => !isOpen(m))]
  }, [markets, cat, q, sort, now]) // eslint-disable-line react-hooks/exhaustive-deps

  const totalVolume = (markets ?? []).reduce((s, m) => s + m.volume, 0n)
  const creatorFees = (markets ?? []).reduce((s, m) => s + m.creator_fees, 0n)
  const onPickMarket = (m: Market, yes: boolean) => setPick({ m, yes, title: displayQuestion(m) })
  const recent = useRecentTrades(markets)
  const { rows } = usePositions(address, markets, recent)

  return (
    <div className="page-in">
      <Container className="pt-6 md:pt-8">
        <section className="panel-glow relative overflow-hidden rounded-3xl border border-border">
          <div className="grid items-center gap-2 lg:grid-cols-[1.05fr_1fr]">
            <div className="relative z-10 p-6 md:p-10">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand-soft/70 px-3 py-1 text-[12px] font-semibold text-brand">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />Prediction market · Stellar testnet
              </span>
              <h1 className="display mt-4 text-[40px] leading-[1.02] md:text-[58px]">Call it <span className="text-accent">before</span><br />it happens.</h1>
              <p className="mt-4 max-w-[46ch] text-[15px] text-text-2 md:text-[17px]">
                Trade sports, crypto, politics and AI. Every market opens at an evidence-based estimate, then your trades set the price.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href="#markets" className={clsx(buttonPrimary, 'gap-2 px-5 py-3 shadow-[0_10px_30px_-10px_rgb(47_111_232/0.9)]')}>Explore markets <IconArrowRight size={16} /></a>
                <Link to="/create" className={clsx(buttonSecondary, 'px-5 py-3')}>Open a market · earn 1%</Link>
              </div>
              <dl className="mt-8 grid max-w-[460px] grid-cols-3 gap-4">
                {[[markets?.length ?? '…', 'Markets'], [compact(totalVolume), 'tUSD traded'], [compact(creatorFees), 'Paid to creators']].map(([v, l]) => (
                  <div key={String(l)}><dd className="num text-[22px] font-bold leading-none md:text-[26px]">{v}</dd><dt className="mt-1.5 text-[12px] text-text-2">{l}</dt></div>
                ))}
              </dl>
            </div>
            <HeroArt featured={board[0] ?? null} />
          </div>
        </section>

        {board.length > 0 && (
          <section aria-label="Trending markets" className="mt-10">
            <SectionTitle icon={flame} title="Trending markets" action={seeAll('#markets', 'See all markets')} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {board.slice(0, 4).map((m) => <TrendCard key={String(m.id)} m={m} trades={recent} />)}
            </div>
          </section>
        )}
        {markets === null && <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-52 animate-pulse rounded-2xl bg-surface" />)}</div>}

        <section aria-label="Your account" className="mt-6 grid gap-3 pb-10 lg:grid-cols-3">
          <PortfolioSnapshot rows={rows} />
          <TopPosition rows={rows} />
          <MiniLeaderboard trades={recent} />
        </section>
      </Container>

      <div id="markets" aria-hidden className="h-0 scroll-mt-28 md:scroll-mt-16" />
      <div className="z-30 border-y border-border bg-bg/95 backdrop-blur md:sticky md:top-14">
        <Container className="flex flex-col gap-2.5 py-2.5 xl:flex-row xl:items-center">
          <ScrollRow label="Categories" className="xl:flex-1">
            {['All', ...CATEGORIES].map((c) => (
              <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCat(c)} className={chip(cat === c)}>
                {c}
                {c !== 'All' && counts[c] ? <span className={chipCount(cat === c)}>{counts[c]}</span> : null}
              </button>
            ))}
          </ScrollRow>
          <div className="flex gap-2 xl:ml-auto">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets" aria-label="Search markets"
              className={clsx(inputBase, 'h-8 py-0 text-[13px] sm:max-w-72 xl:w-52')} />
            <div role="radiogroup" aria-label="Sort" className="inline-grid shrink-0 grid-cols-3 gap-0.5 rounded-lg border border-border bg-surface p-0.5">
              {([['trending', 'Most traded'], ['closing', 'Closing soon'], ['new', 'Newest']] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={sort === k} onClick={() => setSort(k)}
                  className={clsx('h-8 cursor-pointer whitespace-nowrap rounded-md px-2.5 text-[12.5px] font-semibold transition-colors', sort === k ? 'bg-brand-strong text-white' : 'text-text-2 hover:text-text')}>{l}</button>
              ))}
            </div>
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
