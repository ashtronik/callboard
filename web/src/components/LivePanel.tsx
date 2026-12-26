// The match being played right now, or the next one, at the top of the front page.
import { useState } from 'react'
import clsx from 'clsx'
import { Link } from 'react-router-dom'
import { priceShort, SHORT_STATE, whyNot } from '../lib/betCard'
import { chanceOf, hasScore, LEAGUE_NAMES, phaseOf, sidesOf, stateOf, type Bet, type Match, type Team } from '../lib/bets'
import { extrasOf, featuredOf } from '../lib/home'
import { OPEN_IN_PLAY } from '../lib/liveRules'
import { useMatch, useNow, type FreshList, type Seed } from '../lib/useMatch'
import type { BetPick } from './BetCard'
import { Crest, MatchStatus } from './MatchCard'
import { YesNo } from './PlayerCard'

type OnPick = (p: BetPick, seed: Seed) => void

const Frame = ({ children, label }: { children: React.ReactNode; label: string }) => (
  <div className="p-4 pt-0 min-[400px]:p-6 min-[400px]:pt-0 md:p-10 md:pt-0 lg:pl-2 lg:pt-10">
    <article aria-label={label} className="rounded-2xl border border-border bg-surface p-4 md:p-5">{children}</article>
  </div>
)

export function LivePanel({ list, now, onPick }: { list: FreshList; now: number; onPick: OnPick }) {
  const match = list.matches && featuredOf(list.matches, now)
  if (match) return <Featured key={match.id} seed={{ match, at: list.at, ahead: list.ahead }} onPick={onPick} />
  if (!list.matches && !list.problem) return <Frame label="Next match"><div className="h-[300px] animate-pulse rounded-xl bg-bg" role="status" aria-label="Loading the next match" /></Frame>
  return (
    <Frame label="Next match">
      <p role="status" className="py-10 text-center text-[14px] text-text-2">
        {list.matches ? 'No matches in the next 5 days. They show here as soon as they are close.' : navigator.onLine ? 'Matches can’t be read right now. We keep trying.' : 'You are offline. We keep trying.'}
      </p>
    </Frame>
  )
}

/** What can be done at the moment, in one line. */
function noteOf(m: Match, first: Bet | undefined, at: number, now: number): string {
  const state = first && stateOf(m, first, at, now), why = state && whyNot(state, m, first.pick)
  if (why) return why
  if (!first) return m.pricesDown ? 'Prices can’t be read right now. We keep trying.' : 'No prices for this match yet.'
  if (phaseOf(m, now) === 'live') return 'Prices move with the game.'
  return OPEN_IN_PLAY[m.league] ? 'You can bet and sell during the game too.' : 'Bet and sell until kick-off.'
}

function Featured({ seed, onPick }: { seed: Seed; onPick: OnPick }) {
  const [extras, setExtras] = useState<string[]>([])
  const fresh = useMatch(seed.match.id, seed, false, [...sidesOf(seed.match).map((s) => s.bet.pick), ...extras])
  const now = useNow(1_000) + fresh.ahead, m = fresh.match ?? seed.match
  const wanted = extrasOf(m, extras)
  if (wanted.join() !== extras.join()) setExtras(wanted)
  const sides = sidesOf(m), live = phaseOf(m, now) === 'live'
  const pick = (p: BetPick) => onPick(p, { match: m, at: fresh.at, ahead: fresh.ahead })
  const more = extras.flatMap((x) => m.bets.find((b) => b.pick === x) ?? [])
  return (
    <Frame label={live ? 'Live match' : 'Next match'}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="text-[12px] font-medium text-text-2">{live ? '' : 'Next up · '}{LEAGUE_NAMES[m.league]}</span>
        <MatchStatus match={m} now={now} />
      </div>
      <Link to={`/match/${m.id}`} className="mt-3 grid items-center gap-2 rounded-xl bg-bg px-3 py-3 text-[15px] font-semibold hover:bg-elevated min-[560px]:max-lg:grid-cols-[1fr_auto_1fr] xl:grid-cols-[1fr_auto_1fr] min-[560px]:max-lg:gap-3 xl:gap-3 md:text-[16px]">
        <Name team={m.home} score={hasScore(m)} />
        <span className="num hidden whitespace-nowrap text-[26px] font-bold leading-none min-[560px]:max-lg:block xl:block">{hasScore(m) ? `${m.home.score} – ${m.away.score}` : <span className="text-[13px] font-medium text-muted">v</span>}</span>
        <Name team={m.away} score={hasScore(m)} end />
      </Link>
      <p role="status" className="mt-3 text-[13px] font-medium text-text-2">{noteOf(m, sides[0]?.bet, fresh.atOf(sides[0]?.bet.pick ?? ''), now)}</p>
      <div className={clsx('mt-3 grid gap-2', sides.length === 3 ? 'min-[480px]:grid-cols-3' : 'min-[480px]:grid-cols-2')}>
        {sides.map(({ bet, yes, name }) => {
          const state = stateOf(m, bet, fresh.atOf(bet.pick), now), chance = chanceOf(bet, yes), side = bet.price && (yes ? bet.price.yes : bet.price.no)
          const price = state === 'open' && side ? `Buy ${priceShort(side.buy)}` : SHORT_STATE[state] || 'No price'
          return (
            <button key={name} type="button" disabled={state !== 'open'} onClick={() => pick({ match: m.id, pick: bet.pick, yes })} aria-label={`${name}, ${chance === null ? '' : `${chance}% chance, `}${price}`}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-brand hover:bg-brand-soft disabled:cursor-default disabled:border-border disabled:bg-bg min-[480px]:flex-col min-[480px]:justify-between min-[480px]:gap-0.5 min-[480px]:px-2 min-[480px]:py-2.5 min-[480px]:text-center">
              <span className="min-w-0 flex-1 break-words text-[14px] text-text-2 min-[480px]:flex-none min-[480px]:text-[13px]">{name}</span>
              <span className="num text-[20px] font-bold leading-tight">{chance === null ? '–' : `${chance}%`}</span>
              <span className={clsx('num min-w-[62px] text-right text-[13px] font-semibold min-[480px]:text-center', state === 'open' ? 'text-brand' : 'text-text-2')}>{price}</span>
            </button>
          )
        })}
      </div>
      {more.length > 0 && (
        <ul className="mt-3 divide-y divide-border border-t border-border">
          {more.map((bet) => (
            <li key={bet.pick} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 py-2.5 last:pb-0 max-[359px]:grid-cols-1">
              <Link to={`/match/${m.id}?bet=${bet.pick}`} className="min-w-0 break-words py-1 text-[14px] font-medium leading-snug hover:underline">{bet.label}</Link>
              <YesNo match={m} bet={bet} at={fresh.atOf(bet.pick)} now={now} onPick={pick} />
            </li>
          ))}
        </ul>
      )}
    </Frame>
  )
}

/** On a narrow screen each team has its own line with its score. */
function Name({ team: t, score, end = false }: { team: Team; score: boolean; end?: boolean }) {
  return (
    <span className={clsx('flex min-w-0 items-center gap-2.5', end && 'min-[560px]:max-lg:flex-row-reverse xl:flex-row-reverse min-[560px]:max-lg:text-right xl:text-right')}>
      <Crest src={t.logo} name={t.name} size={28} />
      <span className="min-w-0 flex-1 break-words leading-snug">{t.short}</span>
      {score && <span className="num text-[20px] font-bold min-[560px]:max-lg:hidden xl:hidden">{t.score}</span>}
    </span>
  )
}
