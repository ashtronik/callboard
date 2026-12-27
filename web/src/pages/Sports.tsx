// Pick a sport: every league in it has its own section with its next matches.
// One league is split by day instead. A filter shows what it says and nothing else;
// matches from outside it only come under a heading that says so.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { BetDialog, type BetPick } from '../components/BetCard'
import { CantRead, StaleNote } from '../components/Fresh'
import { seeAll } from '../components/HomeParts'
import { MatchCard } from '../components/MatchCard'
import { MatchList, MatchRow } from '../components/MatchRow'
import { Missing } from '../components/Missing'
import { ScrollRow } from '../components/ScrollRow'
import { Container, PageTitle, chip, chipCount } from '../components/ui'
import { LEAGUE_NAMES, type Match, type Phase } from '../lib/bets'
import { sharesOn } from '../lib/held'
import { comingUp, dayOf, leagueAt, leagueOf, ofPhase, SPORTS, sportAt, sportOf, sportOfLeague, sportsPage, STEP } from '../lib/sections'
import { useHeld, useMatches, useNow } from '../lib/useMatch'
import { useApp } from '../state'
import { More } from './Markets'

const PHASES: { k: Phase; label: string }[] = [{ k: 'upcoming', label: 'Upcoming' }, { k: 'live', label: 'Live' }, { k: 'finished', label: 'Finished' }]
const count = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`

export function Sports() {
  const { pathname } = useLocation(), { league: slug } = useParams(), league = leagueOf(slug), sport = league ? sportOfLeague(league) : sportOf(slug)
  const { address } = useApp()
  const { matches, at, ahead, problem } = useMatches()
  const { held, changed } = useHeld(address)
  const now = useNow(5_000) + ahead
  const [pick, setPick] = useState<BetPick | null>(null)
  const [more, setMore] = useState<Record<string, number>>({})
  // Kept in the address, so going back from a match returns to the same day.
  const [params, setParams] = useSearchParams()
  const go = useNavigate()
  // "See all" on a day further down opens that day from its top.
  const asked = params.get('day'), before = useRef(asked)
  useEffect(() => { if (before.current !== asked) { before.current = asked; window.scrollTo(0, 0) } }, [asked])
  const all = useMemo(() => matches ?? [], [matches])
  if (slug && !sport) return <Container className="py-10"><Missing title="This sport is not here" text="The address may have a typing mistake in it." /></Container>

  const phase = PHASES.find((p) => p.k === params.get('show'))?.k ?? 'upcoming'
  const day = params.get('day')
  const { mine, days, day: chosen, leagues, sections, extra, extraTitle } = sportsPage(all, { sport, league, phase, day }, now)

  const seen = pick && all.find((m) => m.id === pick.match)
  const sports = SPORTS.filter((s) => all.some((m) => sportOfLeague(m.league) === s))
  const soon = comingUp(all, now)
  const cards = (list: Match[], tagged: boolean): ReactNode => (
    <>
      <div className="hidden grid-cols-3 gap-4 lg:grid">{list.map((m) => <MatchCard key={m.id} match={m} at={at} now={now} onPick={setPick} />)}</div>
      <div className="lg:hidden"><MatchList>{list.map((m) => <MatchRow key={m.id} match={m} at={at} now={now} onPick={setPick} league={tagged} />)}</MatchList></div>
    </>
  )
  return (
    <div className="page-in">
      <Container className="pb-6 pt-8 md:pt-10"><PageTitle title={league ? LEAGUE_NAMES[league] : sport ?? 'Sports'} sub="Real matches at real prices. Results are paid by themselves." /></Container>
      <div className="z-30 border-y border-border bg-bg md:sticky md:top-14">
        <Container className="py-2.5">
          <ScrollRow label="Sports" className="grid-cols-2 sm:grid-cols-4">
            {[null, ...sports].map((s) => (
              <button key={s ?? 'all'} role="tab" aria-selected={sport === s} onClick={() => go(s ? sportAt(s) : '/sports')} className={chip(sport === s, 'h-9! cursor-pointer')}>
                {s ?? 'All sports'}<span className={clsx(chipCount(sport === s), 'max-xl:hidden')}>{soon.filter((m) => !s || sportOfLeague(m.league) === s).length}</span>
              </button>
            ))}
          </ScrollRow>
        </Container>
      </div>
      <Container className="pt-6">
        {matches && <StaleNote problem={problem} at={at} now={now} />}
        {!matches ? (problem ? <CantRead what="Matches" /> : <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading matches">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-72 animate-pulse rounded-2xl border border-border bg-card" />)}</div>) : (
          <>
            <div className="mb-6 flex flex-col gap-4 lg:flex-row-reverse lg:items-center lg:justify-between">
              <div className="grid shrink-0 grid-cols-3 gap-0.5 self-start rounded-lg border border-border bg-surface p-0.5 max-sm:w-full lg:self-center" role="tablist" aria-label="Match status">
                {PHASES.map(({ k, label }) => (
                  <button key={k} role="tab" aria-selected={phase === k} onClick={() => setParams(k === 'upcoming' ? {} : { show: k }, { replace: true })}
                    className={clsx('inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-semibold transition-colors', phase === k ? 'bg-brand-strong text-white' : 'text-text-2 hover:text-text')}>
                    {label}<span className={clsx('num text-[12px]', phase === k ? 'text-white' : 'text-muted')}>{ofPhase(k, mine, now).length}</span>
                  </button>
                ))}
              </div>
              {phase !== 'live' && days.length > 0 && (
                <div role="tablist" aria-label="Day" className="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
                  <button role="tab" aria-selected={!chosen} onClick={() => setParams(phase === 'upcoming' ? {} : { show: phase }, { replace: true })}
                    className={clsx('h-13 cursor-pointer rounded-xl border px-2 text-[13.5px] font-semibold leading-tight transition-colors sm:min-w-[72px]', !chosen ? 'border-brand-strong bg-brand-strong text-white' : 'border-border bg-surface text-text hover:border-border-hover')}>All days</button>
                  {days.map((d) => {
                    const date = new Date(d.matches[0].kickoff * 1000), on = d === chosen
                    return (
                      <button key={d.name} role="tab" aria-selected={on} aria-label={`${d.name}, ${count(d.matches.length)}`} onClick={() => setParams({ ...(phase !== 'upcoming' && { show: phase }), day: dayOf(d.matches[0]) }, { replace: true })}
                        className={clsx('flex h-13 cursor-pointer flex-col items-center justify-center rounded-xl border px-1 transition-colors sm:min-w-[72px]', on ? 'border-brand-strong bg-brand-strong text-white' : 'border-border bg-surface text-text hover:border-border-hover')}>
                        <span className={clsx('text-[12px] leading-tight', on ? 'text-white' : 'text-text-2')}>{date.toDateString() === new Date(now).toDateString() ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                        <span className="text-[13.5px] font-semibold leading-tight">{date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            {leagues.length > 1 && (
              <nav aria-label="Leagues" className="mb-7 flex flex-wrap gap-2">
                {[null, ...leagues].map((l) => <Link key={l ?? 'all'} to={l ? leagueAt(l) : sportAt(sport!)} aria-current={league === l ? 'page' : undefined} className={clsx('inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-semibold', league === l ? 'bg-brand-soft text-brand ring-1 ring-inset ring-border-hover' : 'text-text-2 hover:bg-elevated hover:text-text')}>{l ? LEAGUE_NAMES[l] : 'All leagues'}<span className={clsx('ml-1.5 text-[12px] font-medium', chipCount(league === l))}>{ofPhase(phase, all.filter((m) => (l ? m.league === l : sportOfLeague(m.league) === sport)), now).length}</span></Link>)}
              </nav>
            )}
            {!days.length && <p className="mb-10 rounded-xl border border-dashed border-border p-8 text-center text-text-2">{phase === 'live' ? 'Nothing is being played right now.' : phase === 'finished' ? 'Nothing finished in the last day.' : 'No matches with prices yet. They show here as soon as they have one.'}</p>}
            <div className="space-y-10">
              {chosen && sections.length > 1 && <h2 className="text-[20px] font-semibold md:text-[22px]">{chosen.name}</h2>}
              {sections.map((g) => {
                const key = `${phase} ${day} ${pathname} ${g.key}`, n = more[key] ?? g.first
                return (
                  <section key={g.key} aria-label={g.title} data-section={g.key}>
                    <div className="mb-4 flex items-center justify-between gap-3 border-b border-border pb-2">
                      <div className="min-w-0"><h3 className="text-[17px] font-semibold leading-tight md:text-[19px]">{g.title}</h3>{g.sub && <p className="text-[13px] text-text-2">{g.sub}</p>}</div>
                      {g.to && g.matches.length > n ? seeAll(g.to, `See all ${g.matches.length}`) : <span className="shrink-0 text-[13px] text-text-2">{count(g.matches.length)}</span>}
                    </div>
                    {cards(g.matches.slice(0, n), false)}
                    {!g.to && <More left={g.matches.length - n} step={STEP} onMore={() => setMore({ ...more, [key]: n + STEP })} />}
                  </section>
                )
              })}
              {extra.length > 0 && (
                <section aria-label="More matches" className="border-t-2 border-border-hover pt-8">
                  <h2 className="mb-4 text-[17px] font-semibold md:text-[19px]">{extraTitle}</h2>
                  {cards(extra, true)}
                </section>
              )}
            </div>
          </>
        )}
      </Container>
      {pick && <BetDialog key={`${pick.match} ${pick.pick} ${pick.yes}`} pick={pick} seed={seen ? { match: seen, at, ahead } : undefined} owned={sharesOn(held, pick.match, pick.pick)} onClose={() => setPick(null)} onDone={changed} />}
    </div>
  )
}
