import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { useApp } from '../state'
import { LEAGUES, groupEvents } from '../lib/groups'
import { MatchCard } from '../components/MatchCard'
import { QuickTrade, type Pick } from '../components/QuickTrade'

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
    <div className="mx-auto max-w-6xl px-4 py-6">
      <section className="mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-sports via-[#4b3cff] to-stellar p-6 text-paper shadow-xl md:p-8">
        <h1 className="display text-4xl md:text-5xl">Call the match</h1>
        <p className="mt-2 max-w-xl text-paper/85">Real fixtures from the Premier League, La Liga, Serie A, Bundesliga and the NBA. Pick a result, trade until kick-off, get paid when the final whistle goes.</p>
      </section>

      <div className="sticky top-[57px] z-30 -mx-4 mb-4 flex items-center gap-2 overflow-x-auto bg-chalk/85 px-4 py-2 backdrop-blur" role="tablist" aria-label="Leagues">
        {['All', ...Object.keys(LEAGUES)].map((k) => (
          <button key={k} role="tab" aria-selected={league === k} onClick={() => setLeague(k)}
            className={clsx('flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
              league === k ? 'text-paper' : 'bg-paper text-ink-soft ring-1 ring-line hover:text-ink')}
            style={league === k ? { background: k === 'All' ? '#12153a' : LEAGUES[k].color } : undefined}>
            {k === 'All' ? 'All leagues' : LEAGUES[k].name}
            {k !== 'All' && counts[k] ? <span className="num rounded-full bg-black/10 px-1.5 text-xs">{counts[k]}</span> : null}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 whitespace-nowrap text-sm text-ink-soft">
          <input type="checkbox" checked={showFinished} onChange={(e) => setShowFinished(e.target.checked)} /> Finished
        </label>
      </div>

      {markets === null && <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-paper" />)}</div>}
      {markets !== null && byDay.length === 0 && (
        <p className="rounded-2xl bg-paper p-8 text-center text-ink-soft">{showFinished ? 'No finished matches yet.' : 'No upcoming matches in this league right now. New fixtures are added every 15 minutes.'}</p>
      )}
      <div className="space-y-8">
        {byDay.map(([day, evs]) => (
          <section key={day}>
            <h2 className="mb-3 text-sm font-semibold text-ink-soft">{day}</h2>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {evs.map((e) => <MatchCard key={e.key} ev={e} onPick={setPick} />)}
            </div>
          </section>
        ))}
      </div>
      <QuickTrade pick={pick} onClose={() => setPick(null)} />
    </div>
  )
}
