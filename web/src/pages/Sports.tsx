import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { BetDialog, type BetPick } from '../components/BetCard'
import { CantRead, StaleNote } from '../components/Fresh'
import { MatchCard } from '../components/MatchCard'
import { ScrollRow } from '../components/ScrollRow'
import { Container, PageTitle, chip, chipCount } from '../components/ui'
import { byDay, inPhase, LEAGUE_NAMES, type League, type Phase } from '../lib/bets'
import { sharesOn } from '../lib/held'
import { useHeld, useMatches, useNow } from '../lib/useMatch'
import { useApp } from '../state'

const LEAGUES = Object.keys(LEAGUE_NAMES) as League[]
const PHASES: { k: Phase; label: string }[] = [
  { k: 'upcoming', label: 'Upcoming' },
  { k: 'live', label: 'Live' },
  { k: 'finished', label: 'Finished' },
]

/** Why a tab is empty. */
function nothing(phase: Phase, league: League | null) {
  const what = league === 'NBA' ? 'games' : 'matches', where = league ? ` in the ${LEAGUE_NAMES[league]}` : ''
  if (phase === 'finished') return `No ${what} finished${where} in the last day.`
  if (phase === 'live') return `No ${what} in play${where} right now.`
  return `No ${what} coming up${where}. They show here 5 days before they start.`
}

export function Sports() {
  const { address } = useApp()
  const { matches, at, ahead, problem } = useMatches()
  const { held, changed } = useHeld(address)
  const now = useNow(5_000) + ahead
  const [pick, setPick] = useState<BetPick | null>(null)

  // Kept in the address, so going back from a match returns to the same list.
  const [params, setParams] = useSearchParams()
  const league = LEAGUES.find((l) => l === params.get('league')) ?? null
  const phase = PHASES.find((p) => p.k === params.get('show'))?.k ?? 'upcoming'
  const show = (key: 'league' | 'show', value: string | null) =>
    setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p }, { replace: true })

  const count = useMemo(() => {
    const all = matches ?? []
    return (l: League | null, p: Phase) => inPhase(l ? all.filter((m) => m.league === l) : all, p, now).length
  }, [matches, now])
  const days = useMemo(() => {
    const list = inPhase((matches ?? []).filter((m) => !league || m.league === league), phase, now)
    return phase === 'live' && list.length ? [{ name: 'Playing now', matches: list }] : byDay(list)
  }, [matches, league, phase, now])
  const seen = pick && matches?.find((m) => m.id === pick.match)

  return (
    <div className="page-in">
      <Container className="pb-6 pt-10">
        <PageTitle title="Sports" sub={`Real matches from the ${LEAGUES.map((l) => LEAGUE_NAMES[l]).join(' and the ')}, at real prices. Open a match for goals, points, corners and players.`} />
      </Container>

      <div className="z-30 border-y border-border bg-bg md:sticky md:top-14">
        <Container className="flex flex-col gap-2 py-2.5 xl:flex-row xl:items-center xl:gap-4">
          <ScrollRow label="Leagues" className="grid-cols-[1fr_1.3fr_.8fr] sm:grid-cols-3 xl:flex-1">
            {[null, ...LEAGUES].map((l) => (
              <button key={l ?? 'all'} role="tab" aria-selected={league === l} onClick={() => show('league', l)} className={chip(league === l, 'h-9! cursor-pointer')}>
                {l ? LEAGUE_NAMES[l] : 'All leagues'}
                {l && matches && <span className={clsx(chipCount(league === l), 'max-xl:hidden')}>{count(l, phase)}</span>}
              </button>
            ))}
          </ScrollRow>
          <div className="grid shrink-0 grid-cols-3 gap-0.5 rounded-lg border border-border bg-surface p-0.5" role="tablist" aria-label="Match status">
            {PHASES.map(({ k, label }) => (
              <button key={k} role="tab" aria-selected={phase === k} onClick={() => show('show', k === 'upcoming' ? null : k)}
                className={clsx('inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[13px] font-semibold transition-colors min-[360px]:px-3', phase === k ? 'bg-brand-strong text-white' : 'text-text-2 hover:text-text')}>
                {k === 'live' && <span className={clsx('h-1.5 w-1.5 rounded-full', count(league, 'live') ? 'bg-no-bar' : 'bg-muted/50', phase === k && 'ring-1 ring-white')} aria-hidden />}
                {label}
                {matches && <span className={clsx('num text-[12px]', phase === k ? 'text-white' : 'text-muted')}>{count(league, k)}</span>}
              </button>
            ))}
          </div>
        </Container>
      </div>

      <Container className="space-y-10 pt-8">
        {matches && <StaleNote problem={problem} at={at} now={now} />}
        {!matches && (problem ? <CantRead what="Matches" /> : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading matches">
            {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-72 animate-pulse rounded-2xl border border-border bg-card" />)}
          </div>
        ))}
        {matches && !days.length && <p className="rounded-xl border border-dashed border-border p-10 text-center text-text-2">{nothing(phase, league)}</p>}
        {days.map((day) => (
          <section key={day.name} aria-label={day.name}>
            <h2 className="mb-3 text-[14px] font-semibold text-text-2">{day.name}</h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {day.matches.map((m) => <MatchCard key={m.id} match={m} at={at} now={now} onPick={setPick} />)}
            </div>
          </section>
        ))}
      </Container>
      {pick && <BetDialog key={`${pick.match} ${pick.pick}`} pick={pick} seed={seen ? { match: seen, at, ahead } : undefined} owned={sharesOn(held, pick.match, pick.pick)} onClose={() => setPick(null)} onDone={changed} />}
    </div>
  )
}
