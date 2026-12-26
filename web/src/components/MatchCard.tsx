import { useState } from 'react'
import clsx from 'clsx'
import { Link } from 'react-router-dom'
import { whyNot } from '../lib/betCard'
import { chanceOf, hasScore, LEAGUE_NAMES, phaseOf, sidesOf, stateOf, type Match, type Team } from '../lib/bets'
import type { BetPick } from './BetCard'
import { CategoryTag, OutcomeHead, OutcomeRow, Status, type OutcomeTone } from './ui'

export function Crest({ src, name, size = 28 }: { src: string; name: string; size?: number }) {
  // A logo that can't be loaded gives way to the team's initials.
  const [broken, setBroken] = useState<string | null>(null)
  if (src && broken !== src) return <img src={src} alt="" onError={() => setBroken(src)} width={size} height={size} loading="lazy" className="shrink-0 object-contain" style={{ width: size, height: size }} />
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase()
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-elevated font-semibold text-text-2" style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.36)) }} aria-hidden>
      {initials}
    </span>
  )
}

export function LiveTag({ detail }: { detail: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-no px-2 py-0.5 text-[12px] font-bold text-white">
      <span className="live-dot h-1.5 w-1.5 shrink-0 rounded-full bg-white" aria-hidden />Live{detail && ` ${detail}`}
    </span>
  )
}

function kickoffLabel(sec: number, now: number) {
  const d = new Date(sec * 1000)
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === new Date(now).toDateString()) return `Today, ${time}`
  return `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}, ${time}`
}

/** Where a match is: its kick-off, the minute, or how it ended. */
export function MatchStatus({ match: m, now }: { match: Match; now: number }) {
  const phase = phaseOf(m, now)
  // Until the score source says it started, its text is still the kick-off time.
  if (phase === 'live') return <LiveTag detail={m.state === 'in' ? m.detail : ''} />
  if (phase === 'finished') return <Status>{m.finished ? 'Full time' : 'Called off'}</Status>
  return <span className="text-right text-[12px] text-text-2">{kickoffLabel(m.kickoff, now)}</span>
}

/** Both crests as one matchup badge. */
function Matchup({ home, away }: { home: Team; away: Team }) {
  return (
    <span className="flex shrink-0 items-center -space-x-1.5" aria-hidden>
      {[home, away].map((t) => <span key={t.id} className="grid h-10 w-10 place-items-center rounded-full bg-bg ring-1 ring-border"><Crest src={t.logo} name={t.name} size={26} /></span>)}
    </span>
  )
}

/** One line under the outcomes when they can't be bought, so the reason is never a guess. */
function reason(m: Match, at: number, now: number): string | null {
  const sides = sidesOf(m)
  if (sides.length) {
    const states = sides.map((s) => stateOf(m, s.bet, at, now))
    if (states.includes('open') || states.every((s) => s === 'Yes' || s === 'No')) return null
    return whyNot(states[0], m)
  }
  if (m.state === 'post') return m.finished ? 'Betting on this match is closed.' : 'This match was called off.'
  return m.pricesDown ? "Prices can't be read right now. We keep trying." : 'No prices for this match yet.'
}

/** A match with who can win it: the chance and the price of a share for each. `at` is when the prices were made. */
export function MatchCard({ match: m, at, now, onPick }: { match: Match; at: number; now: number; onPick?: (p: BetPick) => void }) {
  const sides = sidesOf(m)
  const tones: OutcomeTone[] = sides.length === 3 ? ['blue', 'violet', 'cyan'] : ['blue', 'cyan']
  const lead = Math.max(...sides.map((s) => chanceOf(s.bet, s.yes) ?? 0))
  const why = reason(m, at, now)
  const to = `/match/${m.id}`
  return (
    <article className="lift relative flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <CategoryTag>{LEAGUE_NAMES[m.league]}</CategoryTag>
        <MatchStatus match={m} now={now} />
      </header>
      <div className="flex items-center gap-3">
        <Matchup home={m.home} away={m.away} />
        <h3 className="min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug tracking-[-0.01em] min-[400px]:text-[16px] md:text-[17px]">
          <Link to={to} className="hover:underline">{m.home.name}<br />v {m.away.name}</Link>
        </h3>
        {hasScore(m) && (
          <span className="num shrink-0 text-right text-[18px] font-bold leading-snug" aria-label={`${m.home.score} to ${m.away.score}`}>{m.home.score}<br />{m.away.score}</span>
        )}
      </div>
      <div className="mt-auto space-y-2.5">
        {sides.some((s) => s.bet.price) && <OutcomeHead />}
        {sides.map(({ bet, yes, name }, i) => {
          const chance = chanceOf(bet, yes), state = stateOf(m, bet, at, now), done = state === 'Yes' || state === 'No'
          const won = done && (state === 'Yes') === yes
          const side = bet.price && (yes ? bet.price.yes : bet.price.no)
          if (chance === null || !side) return <Plain key={name} name={name} won={won} lost={done && !won} />
          return (
            <OutcomeRow key={name} label={name} pct={chance} price={Math.round(Number(side.buy) / 100)} tone={tones[i]} lead={chance === lead} won={won} lost={done && !won} closed={state !== 'open'}
              onBuy={onPick && state === 'open' ? () => onPick({ match: m.id, pick: bet.pick, yes }) : undefined} />
          )
        })}
        {why && <p className="text-[13px] text-text-2">{why}</p>}
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-border pt-3 text-[12px] text-text-2">
        <span>{m.state !== 'post' ? 'A share pays 1 tUSD if right' : m.finished ? 'Paid by itself after the result' : 'This match has no result'}</span>
        <Link to={to} className="-my-2 shrink-0 py-2 font-medium text-text hover:text-brand">{m.state === 'post' ? 'Match details' : 'More bets'}</Link>
      </footer>
    </article>
  )
}

/** An outcome without a price: just its name, and how it ended. */
function Plain({ name, won, lost }: { name: string; won: boolean; lost: boolean }) {
  return (
    <div className={clsx('flex items-center justify-between gap-3 text-[14px] font-medium', lost ? 'text-muted' : 'text-text-2')}>
      <span className="min-w-0 break-words">{name}</span>
      {won ? <span className="shrink-0 rounded bg-yes px-1.5 text-[12px] font-bold text-on-yes">Won</span> : <span aria-hidden>–</span>}
    </div>
  )
}

