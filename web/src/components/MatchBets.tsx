// Every bet on a match besides who wins, in tabs: players, goals, points,
// margins, half-time and corners.
import { useState } from 'react'
import clsx from 'clsx'
import { kindsOf, phaseOf, tabsOf, type Match } from '../lib/bets'
import { OPEN_IN_PLAY } from '../lib/liveRules'
import type { Fresh } from '../lib/useMatch'
import type { BetPick } from './BetCard'
import { BetRow, PlayerCard } from './PlayerCard'
import { ScrollRow } from './ScrollRow'
import { chip, chipCount } from './ui'

const FIRST = 6

interface Props { match: Match; at: number; now: number; players: Fresh['players']; onPick: (p: BetPick) => void }

export function MatchBets({ match, at, now, players, onPick }: Props) {
  const [tab, setTab] = useState<string | null>(null)
  const found = tabsOf(match)
  // The tab is there while its prices are on their way, so the others don't jump.
  const tabs = found.some((t) => t.name === 'Players') || (players !== 'loading' && players !== 'down') ? found : [{ name: 'Players', bets: [] }, ...found]
  if (!tabs.length) return null
  const current = tabs.find((t) => t.name === tab) ?? (players === 'loading' ? undefined : tabs.find((t) => t.bets.some((b) => b.price))) ?? tabs[0]
  const shared = { match, at, now, onPick }
  const live = OPEN_IN_PLAY[match.league] && !match.closing && phaseOf(match, now) === 'live'
  return (
    <section aria-label="More bets on this match" className="rounded-xl border border-border bg-surface">
      <div className="border-b border-border px-5 pb-3 pt-5 md:px-4 md:pt-4">
        <h2 className="mb-2.5 font-semibold">{match.state === 'post' ? 'Other bets on this match' : 'More bets on this match'}</h2>
        <ScrollRow label="Kind of bet" className={clsx(tabs.length < 3 ? 'grid-cols-2' : 'grid-cols-3', 'md:auto-cols-fr md:grid-flow-col md:grid-cols-none')}>
          {tabs.map((t) => (
            <button key={t.name} role="tab" aria-selected={t === current} onClick={() => setTab(t.name)} className={chip(t === current, 'h-9! cursor-pointer')}>
              {t.name}{t.bets.length > 0 && <span className={clsx(chipCount(t === current), 'max-[399px]:hidden')}>{t.bets.length}</span>}
            </button>
          ))}
        </ScrollRow>
      </div>
      {current.name === 'Players' ? <Players {...shared} players={players} bets={current.bets} /> : (
        <ul className="divide-y divide-border">{current.bets.map((b) => <BetRow key={b.pick} bet={b} {...shared} />)}</ul>
      )}
      {match.state !== 'post' && <p className="border-t border-border px-5 py-2.5 text-[12px] text-text-2 md:px-4">If there is no real price for a bet, we don’t offer it.{live && ' During play these prices can be a few minutes old. Open a bet to see its price right now.'}</p>}
    </section>
  )
}

function Players({ bets, players, ...shared }: Props & { bets: Match['bets'] }) {
  const [kind, setKind] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  if (!bets.length) {
    return players === 'loading' ? (
      <div className="grid gap-3 p-5 min-[480px]:grid-cols-2 md:grid-cols-3 md:p-4" role="status" aria-label="Loading player bets">
        {Array.from({ length: 3 }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-bg min-[480px]:h-64" />)}
      </div>
    ) : <p role="status" className="px-5 py-8 text-center text-[14px] text-text-2 md:px-4">Player prices can’t be read right now. We keep trying.</p>
  }
  const kinds = kindsOf(bets, shared.match.league)
  const current = kinds.find((k) => k.name === kind) ?? kinds[0]
  // Without a price there is no shirt or team to draw, only the bet's own words.
  const cards = current.bets.filter((b) => b.player), rows = current.bets.filter((b) => !b.player)
  return (
    <>
      {(kinds.length > 1 || cards.length > 0) && (
        <div className="p-5 max-[359px]:p-3 md:p-4">
          {kinds.length > 1 && (
            <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="What the player does">
              {kinds.map((k) => (
                <button key={k.name} aria-pressed={k === current} onClick={() => { setKind(k.name); setAll(false) }}
                  className={chip(k === current, clsx('h-9! cursor-pointer max-xl:grow max-xl:justify-center max-xl:rounded-lg', k !== current && 'max-xl:border-border!'))}>{k.name}</button>
              ))}
            </div>
          )}
          <div className="grid gap-3 min-[480px]:grid-cols-2 md:grid-cols-3">
            {(all ? cards : cards.slice(0, FIRST)).map((b) => <PlayerCard key={b.pick} bet={b} {...shared} />)}
          </div>
          {cards.length > FIRST && (
            <button onClick={() => setAll(!all)} className="mt-3 h-10 w-full cursor-pointer rounded-lg text-[13px] font-semibold text-brand hover:bg-elevated">{all ? 'Show fewer' : `Show all ${cards.length} players`}</button>
          )}
        </div>
      )}
      {rows.length > 0 && <ul className={clsx('divide-y divide-border', (kinds.length > 1 || cards.length > 0) && 'border-t border-border')}>{rows.map((b) => <BetRow key={b.pick} bet={b} {...shared} />)}</ul>}
    </>
  )
}
