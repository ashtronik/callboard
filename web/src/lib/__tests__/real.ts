// Real matches, squads and markets, saved on Dec 25, 2026, for testing typed commands.
import type { Bet, League, Match, Names, Team } from '../bets'
import type { Market } from '../../contracts/callboard'
import { readBet } from '../bets'
import data from './data/real.json'

export const NOW = Date.parse('2026-12-25T09:00:00Z')

const teams = data.teams as unknown as Record<string, [name: string, short: string, letters: string]>
const squads = data.squads as unknown as Record<string, [id: string, name: string][]>
export const names: Names = { teams: squads, missing: false }

const team = (key: string): Team => ({ id: key.split(':')[1], name: teams[key][0], short: teams[key][1], letters: teams[key][2], logo: '', color: '', score: 0 })
export const bet = (pick: string, question: string, over: Partial<Bet> = {}): Bet => ({
  ...readBet({ pick, group: '', label: question, question, id: null, status: 'open', shares: { yes: '0', no: '0' }, price: { yes: { buy: '4000', sell: '3900' }, no: { buy: '6100', sell: '6000' } } }), ...over,
})

export const matches: Match[] = (data.matches as unknown as [string, string, string, number][]).map(([eventId, homeKey, awayKey, kickoff]) => {
  const league = homeKey.split(':')[0] as League, home = team(homeKey), away = team(awayKey), h = home.short, a = away.short
  const bets = league === 'NBA' ? [bet('home', `${h} to beat ${a}`)] : [bet('home', `${h} to beat ${a}`), bet('draw', `${h} v ${a}: draw`), bet('away', `${a} to beat ${h}`)]
  return { id: `${league}:${eventId}`, league, eventId, home, away, kickoff, state: 'pre', finished: false, closing: false, detail: '', reds: 0, corners: 0, bets, pricesDown: false }
})

/** The bets a real match had that day: Villa v Leeds for football, Knicks v Spurs for basketball. */
export function allBets(m: Match): Bet[] {
  const h = m.home.short, a = m.away.short, lines = (list: string) => list.split(' ')
  const by = (side: 'home' | 'away', list: string) => lines(list).map((l) => bet(`${side}-by-${l}`, `${side === 'home' ? h : a} to beat ${side === 'home' ? a : h} by ${Math.ceil(Number(l))} or more`))
  const over = (what: string, list: string, pre = '') => lines(list).map((l) => bet(`${pre && `${pre}-`}${what}-${l}`, pre ? `${pre === 'home' ? h : a} over ${l} ${what} v ${pre === 'home' ? a : h}` : `${h} v ${a}: over ${l} ${what}`))
  if (m.league === 'NBA') return [...m.bets, ...over('points', '190.5 196.5 198.5 200.5 204.5 213.5 218.5 222.5'), ...by('home', '1.5 2.5 3.5 4.5 6.5 8.5 12.5'), ...by('away', '2.5 3.5 4.5 5.5 6.5 7.5 9.5')]
  return [
    ...m.bets, ...over('goals', '0.5 1.5 2.5 3.5 4.5 5.5'), ...over('goals', '0.5 1.5 2.5', 'home'), ...over('goals', '0.5 1.5 2.5 3.5', 'away'),
    bet('both-score', `${h} v ${a}: both teams to score`), ...by('home', '1.5 2.5'), ...by('away', '1.5 2.5'),
    ...lines('0.5 1.5').map((l) => bet(`half-goals-${l}`, `${h} v ${a}: over ${l} first-half goals`)), bet('home-half', `${h} to lead ${a} at half-time`),
    ...over('corners', '7.5 8.5 9.5'), ...over('corners', '5.5', 'home'),
  ]
}

/** Every player gets the kinds of bet his league has. Points line 24.5 for all, so the wording is easy to check. */
export function playerBets(m: Match): Bet[] {
  return ([[m.home, m.away], [m.away, m.home]] as const).flatMap(([own, other]) => (squads[`${m.league}:${own.id}`] ?? []).flatMap(([id, name]) => {
    const one = (stat: string, line: string, does: string) => bet(`player-${id}-${stat}-${line}`, `${name} ${does} v ${other.short}`)
    return m.league === 'NBA'
      ? [one('points', '24.5', 'over 24.5 points'), one('rebounds', '7.5', 'over 7.5 rebounds'), one('assists', '5.5', 'over 5.5 assists'), one('threes', '2.5', 'over 2.5 three-pointers')]
      : [one('goals', '0.5', 'to score'), one('goals', '1.5', 'to score 2 or more'), one('assists', '0.5', 'to have an assist'), one('shots', '0.5', 'to have a shot on target'), one('shots', '1.5', 'to have 2 or more shots on target'), one('cards', '0.5', 'to be booked')]
  }))
}

export const markets = (data.markets as unknown as [number, number, string][]).map(([id, close, question]) => ({
  id: BigInt(id), question, group: '', image: '', creator: 'G', category: '', rules: '', source: '', created_at: 0n, close_time: BigInt(close),
  kind: { tag: 'Event', values: undefined }, status: { tag: 'Open', values: undefined }, resolution: { tag: 'Pending', values: undefined }, proposal: { tag: 'Empty', values: undefined },
  pool_yes: 100n, pool_no: 100n, collateral: 0n, volume: 0n, trades: 0, creator_fees: 0n, bond_held: 0n,
})) as unknown as Market[]
