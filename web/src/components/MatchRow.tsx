import type { ReactNode } from 'react'
import clsx from 'clsx'
import { Link } from 'react-router-dom'
import { hasScore, LEAGUE_NAMES, sidesOf, stateOf, type Match, type Team } from '../lib/bets'
import type { BetPick } from './BetCard'
import { Crest, MatchStatus } from './MatchCard'

/** One club, on a phone with its crest above the name so long names fit: the home side starts at the left edge, the away side ends at the right edge, each over its own price. */
function Club({ team, away, lost }: { team: Team; away?: boolean; lost?: boolean }) {
  return (
    <span data-club={away ? 'away' : 'home'} className={clsx('flex min-w-0 gap-1.5 max-[499px]:flex-col min-[500px]:items-center min-[500px]:gap-2.5', away ? 'text-right max-[499px]:items-end min-[500px]:flex-row-reverse' : 'max-[499px]:items-start', lost && 'text-text-2')}>
      <Crest src={team.logo} name={team.name} size={30} />
      <span className="min-w-0 break-words text-[15px] font-semibold leading-tight">{team.short}</span>
    </span>
  )
}

/** A match in one short block: both clubs across the full width, and a price under each result. */
export function MatchRow({ match: m, at, now, onPick, league = true }: { match: Match; at: number; now: number; onPick: (p: BetPick) => void; league?: boolean }) {
  const sides = sidesOf(m), over = m.state === 'post', gap = m.home.score - m.away.score
  return (
    <li className="p-4">
      <div className="flex items-center justify-between gap-3 text-[12px] text-text-2">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">{league && <span className="font-medium">{LEAGUE_NAMES[m.league]}</span>}<MatchStatus match={m} now={now} /></span>
        <Link to={`/match/${m.id}`} className="-my-2 shrink-0 py-2 font-medium text-text hover:text-brand">{over ? 'Match details' : 'More bets'}</Link>
      </div>
      <div className={clsx('mt-2.5 grid gap-3', !over && 'lg:grid-cols-2 lg:items-center lg:gap-10')}>
        <Link to={`/match/${m.id}`} aria-label={`${m.home.name} v ${m.away.name}`} className="relative grid grid-cols-2 gap-3 min-[500px]:grid-cols-[1fr_auto_1fr] min-[500px]:items-center">
          <Club team={m.home} lost={over && gap < 0} />
          {hasScore(m)
            ? <span className="num max-[499px]:absolute max-[499px]:left-1/2 max-[499px]:top-[5px] max-[499px]:-translate-x-1/2 text-[20px] font-bold leading-none" aria-label={`${m.home.score} to ${m.away.score}`}>{m.home.score}–{m.away.score}</span>
            : <span className="text-[13px] text-text-2 max-[499px]:absolute max-[499px]:left-1/2 max-[499px]:top-[5px] max-[499px]:-translate-x-1/2">v</span>}
          <Club team={m.away} away lost={over && gap > 0} />
        </Link>
        {over ? <p className="text-center text-[13px] font-medium text-text-2">{!m.finished ? 'No result' : gap === 0 ? 'Draw' : `${(gap > 0 ? m.home : m.away).short} won`}</p> : (
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            {sides.map(({ bet, yes, name, team }) => {
              const side = bet.price && (yes ? bet.price.yes : bet.price.no), open = stateOf(m, bet, at, now) === 'open'
              const cost = side ? Math.round(Number(side.buy) / 100) : null
              return (
                <button key={name} type="button" disabled={!open} onClick={() => onPick({ match: m.id, pick: bet.pick, yes })} aria-label={`Buy ${name}${cost ? ` at ${cost} cents a share` : ''}`}
                  className="flex h-12 min-w-0 cursor-pointer flex-col items-center justify-center rounded-lg border border-border bg-brand-soft px-1 text-brand transition-colors hover:border-brand hover:bg-elevated disabled:cursor-default disabled:opacity-60">
                  <span className="text-[12px] font-medium leading-tight text-text-2">{team ? team.letters : 'Draw'}</span>
                  <span className="num text-[15px] font-bold leading-tight">{cost === null ? '–' : `${cost}¢`}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </li>
  )
}
export const MatchList = ({ children }: { children: ReactNode }) => <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{children}</ul>
