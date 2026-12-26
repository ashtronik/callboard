// The front page: the match of the moment, what is traded most, the person's
// own account, and every open market.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { AskBar } from '../components/AskBar'
import { AssistantSection } from '../components/Assistant'
import { BetDialog, type BetPick } from '../components/BetCard'
import { AccountStrip, TrendCard, seeAll } from '../components/HomeParts'
import { IconArrowRight } from '../components/icons'
import { LivePanel } from '../components/LivePanel'
import { LiveTrades } from '../components/LiveTrades'
import { MarketCard } from '../components/MarketCard'
import { MatchCard } from '../components/MatchCard'
import { PlayerCard } from '../components/PlayerCard'
import { QuickTrade, type Pick } from '../components/QuickTrade'
import { ScrollRow } from '../components/ScrollRow'
import { Container, SectionHeader, buttonPrimary, buttonSecondary, chip, chipCount, inputBase } from '../components/ui'
import { inPhase, kindsOf, isPlayerBet, type Match } from '../lib/bets'
import { CATEGORIES } from '../lib/categories'
import { compact } from '../lib/format'
import { displayQuestion } from '../lib/groups'
import { sharesOn } from '../lib/held'
import { countsOf, examplesFrom, listOf, matchesNamed, trendingOf, type Sort } from '../lib/home'
import { useHeld, useMatch, useMatches, useNow, type Seed } from '../lib/useMatch'
import { useRecords } from '../lib/useRecords'
import { useApp } from '../state'

/** Markets and found matches shown before "Show all". */
const FIRST = 24, FOUND = 6

export function Home() {
  const { markets, marketsError, now, address } = useApp()
  const list = useMatches(), matchNow = useNow(5_000) + list.ahead
  const { records, down } = useRecords()
  const { held, changed } = useHeld(address)
  const [params, setParams] = useSearchParams()
  const asked = params.get('c') ?? 'All', cat = (CATEGORIES as readonly string[]).includes(asked) ? asked : 'All'
  const q = params.get('q') ?? ''
  const [sort, setSort] = useState<Sort>('trending')
  const [all, setAll] = useState(false)
  const [pick, setPick] = useState<Pick | null>(null)
  const [bet, setBet] = useState<{ pick: BetPick; seed: Seed } | null>(null)

  const change = (key: string, value: string) => { setAll(false); setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p }, { replace: true }) }

  const trending = useMemo(() => trendingOf(markets ?? [], now), [markets, now])
  const counts = useMemo(() => countsOf(markets ?? [], now), [markets, now])
  const found = useMemo(() => listOf(markets ?? [], { cat, q, sort }, now), [markets, cat, q, sort, now])
  const next = useMemo(() => inPhase(list.matches ?? [], 'upcoming', matchNow), [list.matches, matchNow])
  const named = useMemo(() => (cat === 'All' || cat === 'Sports' ? matchesNamed(list.matches ?? [], q, matchNow) : []), [list.matches, cat, q, matchNow])
  const examples = useMemo(() => examplesFrom(list.matches ?? [], matchNow), [list.matches, matchNow])
  const sports = (cat === 'All' || cat === 'Sports') && !q.trim()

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
                <a href="#markets" className={clsx(buttonPrimary, 'gap-2 px-5 py-3')}>Explore markets <IconArrowRight size={16} /></a>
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
            <SectionHeader title="Trending markets" action={seeAll('#markets', 'See all')} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
              {trending.map((m) => <TrendCard key={String(m.id)} m={m} />)}
            </div>
          </section>
        )}

        <AccountStrip records={records} down={down} />
        <AssistantSection team={examples.team} />
      </Container>

      <div id="markets" aria-hidden className="h-0 scroll-mt-28 md:scroll-mt-16" />
      <div className="z-30 border-y border-border bg-bg/95 backdrop-blur md:sticky md:top-14">
        <Container className="flex flex-col gap-2.5 py-2.5 xl:flex-row xl:items-center">
          <ScrollRow label="Categories" className="grid-cols-3 sm:grid-cols-5 max-sm:[&>button:first-child]:col-span-3 xl:flex-1">
            {['All', ...CATEGORIES].map((c) => (
              <button key={c} role="tab" aria-selected={cat === c} onClick={() => change('c', c === 'All' ? '' : c)} className={chip(cat === c, 'h-9! cursor-pointer')}>
                {c}
                {c !== 'All' && counts[c] ? <span className={clsx(chipCount(cat === c), 'max-xl:hidden')}>{counts[c]}</span> : null}
              </button>
            ))}
          </ScrollRow>
          <div className="flex flex-col gap-2 sm:flex-row xl:ml-auto">
            <input value={q} onChange={(e) => change('q', e.target.value)} placeholder="Search markets" aria-label="Search markets"
              className={clsx(inputBase, 'h-10 py-0 text-[13px] sm:flex-1 xl:hidden')} />
            <div role="radiogroup" aria-label="Sort" className="inline-grid shrink-0 grid-cols-3 gap-0.5 rounded-lg border border-border bg-surface p-0.5">
              {([['trending', 'Most traded'], ['closing', 'Closing soon'], ['new', 'Newest']] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={sort === k} onClick={() => setSort(k)}
                  className={clsx('h-9 cursor-pointer whitespace-nowrap rounded-md px-1.5 text-[12.5px] min-[360px]:px-2.5 font-semibold transition-colors', sort === k ? 'bg-brand-strong text-white' : 'text-text-2 hover:text-text')}>{l}</button>
              ))}
            </div>
          </div>
        </Container>
      </div>

      <Container className="space-y-14 pt-10">
        {sports && next.length > 0 && (
          <section aria-label="Upcoming matches">
            <SectionHeader title="Kicking off soon" sub="Real matches at real prices. Results are paid by themselves." action={seeAll('/sports', 'All matches')} />
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {next.slice(0, 3).map((m) => <MatchCard key={m.id} match={m} at={list.at} now={matchNow} onPick={onBet} />)}
            </div>
          </section>
        )}
        {sports && next[0] && <Players key={next[0].id} seed={{ match: next[0], at: list.at, ahead: list.ahead }} onPick={(p, seed) => setBet({ pick: p, seed })} />}

        {named.length > 0 && (
          <section aria-label="Matches found">
            <SectionHeader title={`Matches for “${q.trim()}”`} action={seeAll('/sports', 'All matches')} />
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {named.slice(0, FOUND).map((m) => <MatchCard key={m.id} match={m} at={list.at} now={matchNow} onPick={onBet} />)}
            </div>
          </section>
        )}

        <section aria-label="Markets">
          <SectionHeader title={q.trim() ? `Markets for “${q.trim()}”` : cat === 'All' ? 'All markets' : cat} sub={cat === 'Sports' && !q.trim() ? 'Questions people opened. Matches are on the Sports page.' : undefined} />
          {markets && marketsError && <p role="status" className="mb-4 text-[13px] text-text-2">New prices can’t be read right now. We keep trying.</p>}
          {markets === null ? (marketsError
            ? <p role="status" className="rounded-xl border border-dashed border-border p-10 text-center text-text-2">{navigator.onLine ? 'Markets can’t be read right now.' : 'You are offline.'} We keep trying.</p>
            : <div role="status" aria-label="Loading markets" className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[292px] animate-pulse rounded-xl bg-card" />)}</div>
          ) : found.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center max-[399px]:p-6">
              <p className="break-words font-semibold">{q.trim() ? `No ${cat === 'All' ? '' : `${cat} `}market has “${q.trim()}” in it.` : `No open ${cat === 'All' ? '' : `${cat} `}markets right now.`}</p>
              <p className="mt-1 text-[14px] text-text-2">Open one yourself and earn 1% of every trade on it.</p>
              <Link to="/create" className={clsx(buttonPrimary, 'mt-5')}>Open a market</Link>
            </div>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
                {found.slice(0, all ? undefined : FIRST).map((m) => <MarketCard key={String(m.id)} m={m} onPick={(x, yes) => setPick({ m: x, yes, title: displayQuestion(x) })} />)}
              </div>
              {!all && found.length > FIRST && <button type="button" onClick={() => setAll(true)} className="mt-3 h-11 w-full cursor-pointer rounded-xl border border-border bg-surface text-[14px] font-semibold text-brand hover:bg-elevated">Show all {found.length}</button>}
            </>
          )}
        </section>

        <LiveTrades markets={markets} />
      </Container>
      {pick && <QuickTrade key={`${pick.m.id} ${pick.yes}`} pick={pick} onClose={() => setPick(null)} />}
      {bet && <BetDialog key={`${bet.pick.match} ${bet.pick.pick} ${bet.pick.yes}`} pick={bet.pick} seed={bet.seed} owned={sharesOn(held, bet.pick.match, bet.pick.pick)} onClose={() => setBet(null)} onDone={changed} />}
    </div>
  )
}

/** A taste of the player bets on the next match. Nothing while there are none. */
function Players({ seed, onPick }: { seed: Seed; onPick: (p: BetPick, seed: Seed) => void }) {
  const fresh = useMatch(seed.match.id, seed, true), now = useNow(5_000) + fresh.ahead
  const match: Match = fresh.match ?? seed.match
  const kind = kindsOf(match.bets.filter((b) => isPlayerBet(b) && b.player && b.price && b.status === 'open'), match.league)[0]
  if (!kind || fresh.players !== 'ready') return null
  return (
    <section aria-label="Player bets">
      <SectionHeader title={match.league === 'NBA' ? 'Players to watch' : 'Players to score'} sub={`${match.home.short} v ${match.away.short}`} action={seeAll(`/match/${match.id}`, 'All players')} />
      <div className="grid gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
        {kind.bets.slice(0, 4).map((b) => <PlayerCard key={b.pick} match={match} bet={b} at={fresh.at} now={now} onPick={(p) => onPick(p, { match, at: fresh.at, ahead: fresh.ahead })} />)}
      </div>
    </section>
  )
}
