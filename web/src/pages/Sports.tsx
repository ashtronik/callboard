import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { useApp } from '../state'
import { LEAGUES, groupEvents } from '../lib/groups'
import { MatchCard } from '../components/MatchCard'
import { QuickTrade, type Pick } from '../components/QuickTrade'
import { Container } from '../components/ui'

export function Sports() {
  const { markets, now } = useApp()
  const [league, setLeague] = useState<string>('All')
  const [showFinished, setShowFinished] = useState(false)
  const [pick, setPick] = useState<Pick | null>(null)

  const events = useMemo(() => groupEvents(markets ?? []), [markets])
  const filtered = useMemo(() => events
    .filter((e) => league === 'All' || e.league === league)
    .filter((e) => (showFinished ? e.resolved || e.kickoff * 1000 < now : !e.resolved && e.kickoff * 1000 > now))
    .sort((a, b) => (showFinished ? b.kickoff - a.kickoff : a.kickoff - b.kickoff)), [events, league, showFinished, now])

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
    for (const e of events) if (!e.resolved && e.kickoff * 1000 > now) c[e.league] = (c[e.league] ?? 0) + 1
    return c
  }, [events, now])

  return (
    <div className="page-in">
      <Container className="pb-6 pt-10">
        <h1 className="display text-[32px] md:text-[40px]">Sports</h1>
        <p className="mt-2 max-w-[60ch] text-[15px] text-text-2">Real fixtures from the Premier League, La Liga, Serie A, Bundesliga and the NBA. Trading closes at kick-off; results are proposed from public results and can be disputed.</p>
      </Container>

      <div className="sticky top-14 z-30 border-y border-border bg-bg/95 backdrop-blur">
        <Container className="flex items-center gap-3 py-3">
          <div className="no-scrollbar -mx-4 flex flex-1 gap-1.5 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="Leagues">
            {['All', ...Object.keys(LEAGUES)].map((k) => (
              <button key={k} role="tab" aria-selected={league === k} onClick={() => setLeague(k)}
                className={clsx('flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors',
                  league === k ? 'bg-text text-bg' : 'text-text-2 hover:bg-card hover:text-text')}>
                {k === 'All' ? 'All leagues' : LEAGUES[k].name}
                {k !== 'All' && counts[k] ? <span className={clsx('num text-[11px]', league === k ? 'text-bg/60' : 'text-muted')}>{counts[k]}</span> : null}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 whitespace-nowrap text-[13px] text-text-2">
            <input type="checkbox" checked={showFinished} onChange={(e) => setShowFinished(e.target.checked)} className="accent-[#f4f5f6]" /> Finished
          </label>
        </Container>
      </div>

      <Container className="space-y-10 pt-8">
        {markets === null && <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-56 animate-pulse rounded-xl bg-card" />)}</div>}
        {markets !== null && byDay.length === 0 && (
          <p className="rounded-xl border border-dashed border-border p-10 text-center text-text-2">{showFinished ? 'No finished matches yet.' : 'No upcoming matches in this league right now. New fixtures are added every hour.'}</p>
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
