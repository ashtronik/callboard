import { useMemo, useState } from 'react'
import { useApp } from '../state'
import { LEAGUES, groupEvents } from '../lib/groups'
import { MatchCard } from '../components/MatchCard'
import { QuickTrade, type Pick } from '../components/QuickTrade'
import { Container, PageTitle, chip, chipCount } from '../components/ui'

type Phase = 'upcoming' | 'live' | 'finished'

/** A match counts as live from kick-off until a result is in, for at most 3 hours. */
const LIVE_WINDOW = 3 * 3600_000

function phaseOf(e: { resolved: boolean; kickoff: number }, now: number): Phase {
  if (e.resolved) return 'finished'
  const t = e.kickoff * 1000
  if (t > now) return 'upcoming'
  return now - t < LIVE_WINDOW ? 'live' : 'finished'
}

const PHASES: { k: Phase; label: string }[] = [
  { k: 'upcoming', label: 'Upcoming' },
  { k: 'live', label: 'Live' },
  { k: 'finished', label: 'Finished' },
]

export function Sports() {
  const { markets, now } = useApp()
  const [league, setLeague] = useState<string>('All')
  const [phase, setPhase] = useState<Phase>('upcoming')
  const [pick, setPick] = useState<Pick | null>(null)

  const events = useMemo(() => groupEvents(markets ?? []), [markets])
  const filtered = useMemo(() => events
    .filter((e) => league === 'All' || e.league === league)
    .filter((e) => phaseOf(e, now) === phase)
    .sort((a, b) => (phase === 'upcoming' ? a.kickoff - b.kickoff : b.kickoff - a.kickoff)), [events, league, phase, now])

  const byDay = useMemo(() => {
    const map = new Map<string, typeof filtered>()
    for (const e of filtered) {
      const label = new Date(e.kickoff * 1000).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })
      map.set(label, [...(map.get(label) ?? []), e])
    }
    return [...map.entries()]
  }, [filtered])

  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const e of events) if (phaseOf(e, now) === phase) c[e.league] = (c[e.league] ?? 0) + 1
    return c
  }, [events, now, phase])
  const phaseCounts = useMemo(() => {
    const c: Record<Phase, number> = { upcoming: 0, live: 0, finished: 0 }
    for (const e of events) if (league === 'All' || e.league === league) c[phaseOf(e, now)] += 1
    return c
  }, [events, now, league])

  return (
    <div className="page-in">
      <Container className="pb-6 pt-10">
        <PageTitle title="Sports" sub="Real fixtures from the Premier League, La Liga, Serie A, Bundesliga and the NBA. Trading closes at kick-off; results are proposed from public results and can be disputed." />
      </Container>

      <div className="z-30 border-y border-border bg-bg/95 backdrop-blur md:sticky md:top-14">
        <Container className="flex flex-col gap-2 py-2.5 md:flex-row md:items-center md:gap-4">
          <div className="no-scrollbar -mx-4 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="League">
            {['All', ...Object.keys(LEAGUES)].map((k) => (
              <button key={k} role="tab" aria-selected={league === k} onClick={() => setLeague(k)} className={chip(league === k)}>
                {k === 'All' ? 'All leagues' : LEAGUES[k].name}
                {k !== 'All' && counts[k] ? <span className={chipCount(league === k)}>{counts[k]}</span> : null}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 md:border-l md:border-border md:pl-4" role="tablist" aria-label="Match status">
            {PHASES.map((x) => (
              <button key={x.k} role="tab" aria-selected={phase === x.k} onClick={() => setPhase(x.k)} className={chip(phase === x.k)}>
                {x.k === 'live' && <span className={phaseCounts.live ? 'h-1.5 w-1.5 rounded-full bg-no-bar' : 'h-1.5 w-1.5 rounded-full bg-muted/50'} aria-hidden />}
                {x.label}
                <span className={chipCount(phase === x.k)}>{phaseCounts[x.k]}</span>
              </button>
            ))}
          </div>
        </Container>
      </div>

      <Container className="space-y-10 pt-8">
        {markets === null && <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-56 animate-pulse rounded-xl bg-card" />)}</div>}
        {markets !== null && byDay.length === 0 && (
          <p className="rounded-xl border border-dashed border-border p-10 text-center text-text-2">{phase === 'finished' ? 'No finished matches yet.' : phase === 'live' ? 'No matches in play right now.' : 'No upcoming matches in this league right now. New fixtures are added every hour.'}</p>
        )}
        {byDay.map(([day, evs]) => (
          <section key={day}>
            <h2 className="mb-3 text-[13px] font-medium text-text-2">{day}</h2>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {evs.map((e) => <MatchCard key={e.key} ev={e} onPick={setPick} />)}
            </div>
          </section>
        ))}
      </Container>
      <QuickTrade pick={pick} onClose={() => setPick(null)} />
    </div>
  )
}
