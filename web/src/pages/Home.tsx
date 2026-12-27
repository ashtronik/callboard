// The front page: the match of the moment, what is traded most, the person's
// own account, and every open market.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { AskBar } from '../components/AskBar'
import { AssistantSection } from '../components/Assistant'
import { BetDialog, type BetPick } from '../components/BetCard'
import { AccountStrip, TrendCard, seeAll } from '../components/HomeParts'
import { CategoryIcon, IconArrowRight } from '../components/icons'
import { LivePanel } from '../components/LivePanel'
import { Container, SectionHeader, buttonPrimary, buttonSecondary } from '../components/ui'
import { MatchList, MatchRow } from '../components/MatchRow'
import { compact } from '../lib/format'
import { catAt, comingUp } from '../lib/sections'
import { CATEGORIES } from '../lib/categories'
import { sharesOn } from '../lib/held'
import { countsOf, examplesFrom, trendingOf } from '../lib/home'
import { useHeld, useMatches, useNow, type Seed } from '../lib/useMatch'
import { useRecords } from '../lib/useRecords'
import { useApp } from '../state'


export function Home() {
  const { markets, marketsError, now, address } = useApp()
  const list = useMatches(), matchNow = useNow(5_000) + list.ahead
  const { records, down } = useRecords()
  const { held, changed } = useHeld(address)
  const [bet, setBet] = useState<{ pick: BetPick; seed: Seed } | null>(null)


  const trending = useMemo(() => trendingOf(markets ?? [], now), [markets, now])
  const counts = useMemo(() => countsOf(markets ?? [], now), [markets, now])
  const next = useMemo(() => comingUp(list.matches ?? [], matchNow), [list.matches, matchNow])
  const examples = useMemo(() => examplesFrom(list.matches ?? [], matchNow), [list.matches, matchNow])

  const onBet = (p: BetPick) => {
    const match = list.matches?.find((m) => m.id === p.match)
    if (match) setBet({ pick: p, seed: { match, at: list.at, ahead: list.ahead } })
  }
  const traded = markets && records ? markets.reduce((s, m) => s + m.volume, records.bet) : null
  const fees = markets?.reduce((s, m) => s + m.creator_fees, 0n)

  return (
    <div className="page-in">
      <Container className="pt-6 md:pt-8">
        <section className="panel-glow relative overflow-hidden rounded-3xl border border-border">
          <div className="grid items-center gap-2 lg:grid-cols-[1.05fr_1fr] [&>*]:min-w-0">
            <div className="p-6 md:p-10">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand-soft/70 px-3 py-1 text-[12px] font-semibold text-brand">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />Prediction market · Stellar testnet
              </span>
              <h1 className="display mt-4 text-[36px] leading-[1.02] min-[360px]:text-[40px] md:text-[58px]">Call it <span className="text-accent">before</span><br />it happens.</h1>
              <p className="mt-4 max-w-[46ch] text-[15px] text-text-2 md:text-[17px]">
                Trade sports, crypto, politics and AI. Match and player prices come from real bookmakers and prediction markets, and NBA bets stay open during the game.
              </p>
              <div className="mt-6"><AskBar examples={examples.bets} /></div>
              <div className="mt-4 flex flex-col gap-2.5 min-[430px]:flex-row min-[430px]:flex-wrap min-[430px]:gap-3">
                <Link to="/markets" className={clsx(buttonPrimary, 'gap-2 px-5 py-3')}>Explore markets <IconArrowRight size={16} /></Link>
                <Link to="/create" className={clsx(buttonSecondary, 'px-5 py-3')}>Open a market · earn 1%</Link>
              </div>
              <dl className="mt-6 flex flex-wrap justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3.5 md:px-5">
                {[[markets ? markets.length.toLocaleString('en-US') : '–', 'Markets'], [traded === null ? '–' : compact(traded), 'tUSD traded'], [fees === undefined ? '–' : compact(fees), 'Paid to creators']].map(([v, l]) => (
                  <div key={l} className="flex flex-col"><dt className="order-2 mt-1.5 text-[12px] text-text-2">{l}</dt><dd className="fig text-[22px] font-bold leading-none md:text-[26px]">{v}</dd></div>
                ))}
              </dl>
            </div>
            <LivePanel list={list} now={matchNow} onPick={(p, seed) => setBet({ pick: p, seed })} />
          </div>
        </section>

        {markets === null && !marketsError && <div role="status" aria-label="Loading markets" className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-52 animate-pulse rounded-2xl bg-surface" />)}</div>}
        {trending.length > 0 && (
          <section aria-label="Trending markets" className="mt-10">
            <SectionHeader title="Trending markets" action={seeAll('/markets', 'All markets')} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0 max-sm:[&>*:nth-child(n+3)]:hidden">
              {trending.map((m) => <TrendCard key={String(m.id)} m={m} />)}
            </div>
          </section>
        )}

        {next.length > 0 && (
          <section aria-label="Next matches" className="mt-10">
            <SectionHeader title="Kicking off soon" action={seeAll('/sports', 'All sports')} />
            <MatchList>{next.slice(0, 3).map((m) => <MatchRow key={m.id} match={m} at={list.at} now={matchNow} onPick={onBet} />)}</MatchList>
          </section>
        )}
        {markets && (
          <section aria-label="Categories" className="mt-10">
            <SectionHeader title="Browse by category" />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
              {CATEGORIES.filter((c) => c === 'Sports' || counts[c]).map((c) => (
                <Link key={c} to={catAt(c)} className="lift flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 max-[359px]:gap-2 max-[359px]:p-2 max-[359px]:[&>span:first-child]:hidden">
                  <CategoryIcon category={c} size={38} />
                  <span className="min-w-0"><span className="block text-[14px] font-semibold leading-tight">{c}</span><span className="text-[12px] text-text-2">{c === 'Sports' ? `${next.length} matches` : `${counts[c]} ${counts[c] === 1 ? 'market' : 'markets'}`}</span></span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <div className="mt-10"><AccountStrip records={records} down={down} /></div>
        <AssistantSection team={examples.team} />
      </Container>

      {bet && <BetDialog key={`${bet.pick.match} ${bet.pick.pick} ${bet.pick.yes}`} pick={bet.pick} seed={bet.seed} owned={sharesOn(held, bet.pick.match, bet.pick.pick)} onClose={() => setBet(null)} onDone={changed} />}
    </div>
  )
}
