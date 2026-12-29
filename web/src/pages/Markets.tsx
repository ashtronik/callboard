// Every category in its own section, and one page for each.
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { BetDialog, type BetPick } from '../components/BetCard'
import { assetOf, seeAll } from '../components/HomeParts'
import { CategoryIcon } from '../components/icons'
import { LiveTrades } from '../components/LiveTrades'
import { MarketCard } from '../components/MarketCard'
import { Crest, MatchStatus } from '../components/MatchCard'
import { MatchList, MatchRow } from '../components/MatchRow'
import { Missing } from '../components/Missing'
import { QuickTrade, type Pick } from '../components/QuickTrade'
import { ScrollRow } from '../components/ScrollRow'
import { Container, PageTitle, SectionHeader, buttonPrimary, chip, chipCount, inputBase } from '../components/ui'
import { CATEGORIES } from '../lib/categories'
import { priceYesBps, type Market } from '../lib/chain'
import { timeLeft } from '../lib/format'
import { displayQuestion } from '../lib/groups'
import { sharesOn } from '../lib/held'
import { countsOf, listOf, matchesNamed, type Sort } from '../lib/home'
import { catAt, catOf, comingUp, SPORTS, sportAt, sportOfLeague, STEP } from '../lib/sections'
import { useHeld, useMatches, useNow } from '../lib/useMatch'
import { useApp } from '../state'

const IN_SECTION = 3
const TOPICS = CATEGORIES.filter((c) => c !== 'Sports')

export function Markets() {
  const { cat: slug } = useParams(), cat = catOf(slug)
  const [params, setParams] = useSearchParams(), q = params.get('q') ?? ''
  const { markets, marketsError, now, address } = useApp()
  const list = useMatches(), matchNow = useNow(5_000) + list.ahead
  const { held, changed } = useHeld(address)
  const go = useNavigate()
  const [sort, setSort] = useState<Sort>('trending')
  const [shown, setShown] = useState({ of: '', n: STEP })
  const [pick, setPick] = useState<Pick | null>(null)
  const [bet, setBet] = useState<BetPick | null>(null)
  const buy = (m: Market, yes: boolean) => setPick({ m, yes, title: displayQuestion(m) })

  const counts = useMemo(() => countsOf(markets ?? [], now), [markets, now])
  const soon = useMemo(() => comingUp(list.matches ?? [], matchNow), [list.matches, matchNow])
  const found = useMemo(() => (cat || q.trim() ? listOf(markets ?? [], { cat: cat ?? 'All', q, sort }, now) : []), [markets, cat, q, sort, now])
  const named = useMemo(() => (cat ? [] : matchesNamed(list.matches ?? [], q, matchNow)), [list.matches, cat, q, matchNow])
  if (slug && !cat) return <Container className="py-10"><Missing title="This category does not exist" text="The address may have a typing mistake in it." /></Container>

  const key = `${slug} ${q} ${sort}`, n = shown.of === key ? shown.n : STEP
  const seen = bet && list.matches?.find((m) => m.id === bet.match)
  const waiting = markets === null
  return (
    <div className="page-in">
      <Container className="pb-6 pt-8 md:pt-10">
        <PageTitle title={cat ?? 'Markets'} sub={cat ? `Every open ${cat === 'AI' ? 'AI' : cat.toLowerCase()} market. Buy Yes or No, and sell whenever you like.` : 'Pick a category, or start with the most traded in each.'} />
      </Container>
      <div className="z-30 border-y border-border bg-bg md:sticky md:top-14">
        <Container className="flex flex-col gap-2.5 py-2.5 xl:flex-row xl:items-center">
          <ScrollRow label="Categories" className="grid-cols-3 sm:grid-cols-5 xl:flex-1">
            {['All', ...CATEGORIES].map((c) => {
              const on = c === (cat ?? 'All')
              return (
                <button key={c} role="tab" aria-selected={on} onClick={() => go(c === 'All' ? '/markets' : catAt(c))} className={chip(on, 'h-9! cursor-pointer')}>
                  {c}{c !== 'All' && (c === 'Sports' ? soon.length : counts[c]) ? <span className={clsx(chipCount(on), 'max-xl:hidden')}>{c === 'Sports' ? soon.length : counts[c]}</span> : null}
                </button>
              )
            })}
          </ScrollRow>
          {!cat && <input value={q} onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} placeholder="Search markets and teams" aria-label="Search markets and teams" className={clsx(inputBase, 'h-10 py-0 text-[13px] xl:w-56')} />}
          {cat && (
            <div role="radiogroup" aria-label="Sort" className="grid shrink-0 grid-cols-3 gap-0.5 rounded-lg border border-border bg-surface p-0.5">
              {([['trending', 'Most traded'], ['closing', 'Closing soon'], ['new', 'Newest']] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={sort === k} onClick={() => setSort(k)}
                  className={clsx('h-9 cursor-pointer whitespace-nowrap rounded-md px-1.5 text-[12.5px] font-semibold transition-colors min-[360px]:px-2.5', sort === k ? 'bg-brand-strong text-white' : 'text-text-2 hover:text-text')}>{l}</button>
              ))}
            </div>
          )}
        </Container>
      </div>

      <Container className="space-y-10 pt-8">
        {marketsError && <p role="status" className="text-[14px] text-text-2">{waiting ? 'Markets can’t be read right now.' : 'New prices can’t be read right now.'} We keep trying.</p>}
        {waiting && !marketsError && <div role="status" aria-label="Loading markets" className="grid gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-card" />)}</div>}

        {!waiting && !cat && !q.trim() && (
          <div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            {(soon.length > 0 || counts.Sports > 0) && (
              <section aria-label="Sports" className="rounded-2xl border border-border bg-card">
                <SectionTop cat="Sports" sub={soon.length ? `${soon.length} matches with prices` : 'Questions people opened'} to="/sports" />
                <ul className="flex flex-wrap gap-2 border-t border-border p-4">
                  {SPORTS.filter((x) => soon.some((m) => sportOfLeague(m.league) === x)).map((x) => <li key={x}><Link to={sportAt(x)} className="inline-flex h-9 items-center rounded-lg bg-brand-soft px-3 text-[13px] font-semibold text-brand hover:bg-elevated">{x}</Link></li>)}
                  {counts.Sports ? <li><Link to="/markets/sports" className="inline-flex h-9 items-center rounded-lg bg-brand-soft px-3 text-[13px] font-semibold text-brand hover:bg-elevated">Questions</Link></li> : null}
                </ul>
                <ul className="divide-y divide-border border-t border-border">
                  {soon.slice(0, 3).map((m) => (
                    <li key={m.id}><Link to={`/match/${m.id}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 hover:bg-bg">
                      <span className="flex flex-wrap items-center gap-2 text-[14px] font-medium"><Crest src={m.home.logo} name={m.home.name} size={20} />{m.home.short}<span className="text-text-2">v</span><Crest src={m.away.logo} name={m.away.name} size={20} />{m.away.short}</span>
                      <MatchStatus match={m} now={matchNow} />
                    </Link></li>
                  ))}
                </ul>
              </section>
            )}
            {TOPICS.filter((c) => counts[c]).map((c) => (
              <Section key={c} cat={c} count={counts[c]} markets={listOf(markets, { cat: c, q: '', sort: 'trending' }, now).slice(0, IN_SECTION)} now={now} onBuy={buy} />
            ))}
          </div>
        )}

        {!cat && !list.matches && list.problem === 'down' && <p role="status" className="text-[14px] text-text-2">Matches can’t be read right now. We keep trying.</p>}
        {named.length > 0 && (
          <section aria-label="Matches found">
            <SectionHeader title={`Matches for “${q.trim()}”`} action={seeAll('/sports', 'All sports')} />
            <MatchList>{named.slice(0, 6).map((m) => <MatchRow key={m.id} match={m} at={list.at} now={matchNow} onPick={setBet} />)}</MatchList>
          </section>
        )}
        {!waiting && (cat || q.trim()) && (
          <section aria-label="Markets">
            {q.trim() && <SectionHeader title={`Markets for “${q.trim()}”`} />}
            {!found.length ? (
              <div className="rounded-xl border border-dashed border-border p-10 text-center max-[399px]:p-6">
                <p className="break-words font-semibold">{q.trim() ? `No market has “${q.trim()}” in it.` : `No open ${cat} markets right now.`}</p>
                <Link to="/create" className={clsx(buttonPrimary, 'mt-5')}>Open a market</Link>
              </div>
            ) : (
              <>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">{found.slice(0, n).map((m) => <MarketCard key={String(m.id)} m={m} onPick={buy} />)}</div>
                <More left={found.length - n} step={STEP} onMore={() => setShown({ of: key, n: n + STEP })} />
              </>
            )}
          </section>
        )}
        {!cat && !q.trim() && <LiveTrades markets={markets} count={5} />}
      </Container>
      {pick && <QuickTrade key={`${pick.m.id} ${pick.yes}`} pick={pick} onClose={() => setPick(null)} />}
      {bet && <BetDialog key={`${bet.match} ${bet.pick} ${bet.yes}`} pick={bet} seed={seen ? { match: seen, at: list.at, ahead: list.ahead } : undefined} owned={sharesOn(held, bet.match, bet.pick)} onClose={() => setBet(null)} onDone={changed} />}
    </div>
  )
}

export function More({ left, step, onMore }: { left: number; step: number; onMore: () => void }) {
  if (left <= 0) return null
  return <button type="button" onClick={onMore} className="mt-4 h-11 w-full cursor-pointer rounded-xl border border-border bg-surface text-[14px] font-semibold text-brand hover:bg-elevated">Show {Math.min(step, left)} more · {left} left</button>
}

function SectionTop({ cat, sub, to }: { cat: string; sub: string; to: string }) {
  return (
    <div className="flex items-center gap-3 p-4">
      <CategoryIcon category={cat} size={38} />
      <div className="min-w-0 flex-1"><h2 className="text-[17px] font-semibold leading-tight">{cat}</h2><p className="text-[12.5px] text-text-2">{sub}</p></div>
      {seeAll(to)}
    </div>
  )
}

function Section({ cat, count, markets, now, onBuy }: { cat: string; count: number; markets: Market[]; now: number; onBuy: (m: Market, yes: boolean) => void }) {
  return (
    <section aria-label={cat} className="rounded-2xl border border-border bg-card">
      <SectionTop cat={cat} sub={`${count} open ${count === 1 ? 'market' : 'markets'}`} to={catAt(cat)} />
      <ul className="divide-y divide-border border-t border-border max-sm:[&>li:nth-child(n+3)]:hidden">
        {markets.map((m) => {
          const p = Math.round(priceYesBps(m) / 100)
          return (
            <li key={String(m.id)} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3">
              <Link to={`/m/${m.id}`} className="flex min-w-0 flex-1 basis-52 items-center gap-3 hover:underline">
                {assetOf(m) && <CategoryIcon category={cat} asset={assetOf(m)} size={26} />}
                <span className="min-w-0"><span className="block break-words text-[14px] font-medium leading-snug">{displayQuestion(m)}</span><span className="text-[12px] text-text-2">{timeLeft(m.close_time, now)}</span></span>
              </Link>
              <span className="grid shrink-0 grid-cols-2 gap-2 max-sm:w-full">
                <button type="button" onClick={() => onBuy(m, true)} aria-label={`Buy Yes at ${p} cents a share`} className="num h-9 cursor-pointer rounded-lg bg-yes-soft px-3 text-[13px] font-bold text-yes hover:bg-yes hover:text-on-yes">Yes {p}¢</button>
                <button type="button" onClick={() => onBuy(m, false)} aria-label={`Buy No at ${100 - p} cents a share`} className="num h-9 cursor-pointer rounded-lg bg-no-soft px-3 text-[13px] font-bold text-no hover:bg-no hover:text-on-no">No {100 - p}¢</button>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
