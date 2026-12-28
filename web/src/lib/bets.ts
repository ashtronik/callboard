// Bets on matches, as the pages use them: reads the answers of /api/live,
// joins the player bets to their match, and says what can be done with a bet
// right now. Everything is worked out from the server's time, not the clock of
// the person's device, which can be wrong.
import { ApiError } from './account'
import { isTwoWay, OPEN_IN_PLAY, type League } from './liveRules'

export type { League }
export const LEAGUE_NAMES: Record<League, string> = { EPL: 'Premier League', LAL: 'La Liga', SEA: 'Serie A', ELC: 'Championship', FL1: 'Ligue 1', NBA: 'NBA', NFL: 'NFL' }

export interface Team { id: string; name: string; short: string; letters: string; logo: string; color: string; score: number }
export interface Player { id: string; name: string; team: 'home' | 'away'; shirt: string; photo: string }
/** Hundredths of a cent for a share that pays 1 tUSD: 5133 is 51.33 cents. */
export interface SidePrice { buy: bigint; sell: bigint }
export type BetStatus = 'open' | 'paused' | 'Yes' | 'No' | 'Void'

export interface Bet {
  /** Short name that is the same everywhere: "home", "goals-2.5", "player-123-goals-0.5". */
  pick: string
  group: string
  label: string
  question: string
  /** Its number on Stellar, once somebody has bought it. */
  id: bigint | null
  status: BetStatus
  shares: { yes: bigint; no: bigint }
  price: { yes: SidePrice; no: SidePrice } | null
  player?: Player
  /** Bookmakers behind the price. 0 = worked out from the price for one goal. */
  books?: number
}

export interface Match {
  id: string
  league: League
  eventId: string
  home: Team
  away: Team
  /** Unix seconds. */
  kickoff: number
  state: 'pre' | 'in' | 'post'
  finished: boolean
  /** The last minutes of a basketball game, when nothing can be bought or sold. */
  closing: boolean
  detail: string
  reds: number
  corners: number
  bets: Bet[]
  /** Prices could not be read, which is not the same as having none. */
  pricesDown: boolean
}

export interface PlayerBets { bets: Bet[]; pricesDown: boolean }

// ---------- reading ----------

/** What a value looks like after a trip through JSON: big numbers are text. */
export type Sent<T> = T extends bigint ? string : T extends object ? { [K in keyof T]: Sent<T[K]> } : T

const readSide = (p: Sent<SidePrice>): SidePrice => ({ buy: BigInt(p.buy), sell: BigInt(p.sell) })
export const readBet = (b: Sent<Bet>): Bet => ({
  ...b,
  id: b.id === null ? null : BigInt(b.id),
  shares: { yes: BigInt(b.shares.yes), no: BigInt(b.shares.no) },
  price: b.price && { yes: readSide(b.price.yes), no: readSide(b.price.no) },
})
export const readMatch = (m: Sent<Match>): Match => ({ ...m, bets: m.bets.map(readBet) })

export interface Answer<T> {
  data: T
  /** When the server made it, in milliseconds. */
  at: number
  /** How far the server's clock is ahead of this device's, in milliseconds. */
  ahead: number
}

/** A shared answer keeps the date it was made and says its age next to it. */
export function clockGap(headers: Headers, now = Date.now()): number {
  const date = Date.parse(headers.get('date') ?? '')
  return Number.isNaN(date) ? 0 : date + Number(headers.get('age') ?? 0) * 1000 - now
}

const TIMEOUT = 30_000

async function get<S extends { at: number }, T>(query: string, read: (sent: S) => T): Promise<Answer<T>> {
  const res = await fetch(`/api/live${query}`, { signal: AbortSignal.timeout(TIMEOUT) })
  const sent = await res.json().catch(() => null)
  if (!res.ok || !sent) throw new ApiError(sent?.error ?? 'Matches could not be loaded.', res.status, sent?.code)
  return { data: read(sent), at: sent.at, ahead: clockGap(res.headers) }
}

export const loadMatches = () => get('', (a: { matches: Sent<Match>[]; at: number }) => a.matches.map(readMatch))
export const loadMatch = (id: string) => get(`?match=${id}`, (a: { match: Sent<Match>; at: number }) => readMatch(a.match))
/** The price of one bet, read from its own market. `at` is when that market gave it. */
export const loadPrice = (id: string, pick: string) =>
  get(`?match=${id}&pick=${pick}`, (a: { yes: Sent<SidePrice>; no: Sent<SidePrice>; at: number }) => ({ yes: readSide(a.yes), no: readSide(a.no) }))
export const loadPlayers = (id: string) =>
  get(`?players=${id}`, (a: { bets: Sent<Bet>[]; pricesDown: boolean; at: number }): PlayerBets => ({ bets: a.bets.map(readBet), pricesDown: a.pricesDown }))

/** Everyone who plays in the coming matches, by team ("EPL:359"): ESPN's number and name. */
export interface Names {
  teams: Record<string, [id: string, name: string][]>
  /** True when a squad could not be read. */
  missing: boolean
}
export const loadNames = () => get('?names', ({ teams, missing }: Names & { at: number }): Names => ({ teams, missing }))

/**
 * One match with its player bets. Their prices come from an answer that is
 * shared for hours; whether a bet is open comes from the match, which is fresh.
 */
export function withPlayers(m: Match, players: PlayerBets | null): Match {
  if (!players) return m
  const fresh = new Map(m.bets.map((b) => [b.pick, b]))
  const joined = players.bets.map((b) => {
    const now = fresh.get(b.pick)
    fresh.delete(b.pick)
    return now ? { ...b, id: now.id, status: now.status, shares: now.shares, price: now.status === 'open' ? b.price : null } : b
  })
  return { ...m, bets: [...m.bets.filter((b) => fresh.has(b.pick)), ...joined] }
}

// ---------- what can be done now ----------

/** Prices read one by one, by bet. Null: that bet has no price right now. */
export type OwnPrices = Record<string, { price: Bet['price']; at: number }>

/** The match with those prices in place of the listed ones. Paused and decided bets keep having none. */
export function withPrices(m: Match, own: OwnPrices): Match {
  if (!m.bets.some((b) => own[b.pick])) return m
  return { ...m, bets: m.bets.map((b) => (own[b.pick] && b.status === 'open' ? { ...b, price: own[b.pick].price } : b)) }
}

/** During play a listed price can be minutes old, so a bet somebody looks at is priced on its own. */
export const ownPriced = (m: Match, pick: string, now: number) =>
  m.state !== 'post' && !m.closing && OPEN_IN_PLAY[m.league] && !isPlayerBet({ pick }) && phaseOf(m, now) === 'live'

export type Phase = 'upcoming' | 'live' | 'finished'
/** The clock starts a match even if the page was loaded before kick-off. */
export function phaseOf(m: Match, now: number): Phase {
  if (m.state === 'post') return 'finished'
  return m.state === 'in' || now >= m.kickoff * 1000 ? 'live' : 'upcoming'
}

/** A match that was called off has no score to show. */
export const hasScore = (m: Match) => m.state === 'in' || (m.state === 'post' && m.finished)

export const isPlayerBet = (b: Pick<Bet, 'pick'>) => b.pick.startsWith('player-')

/** Match prices older than this are not offered. */
export const MAX_AGE = 60_000

export type BetState =
  | 'open'
  /** Prices are too old and are being asked for again. */
  | 'updating'
  | 'paused'
  /** No real price at the moment, so it isn't offered. */
  | 'unpriced'
  /** The price source didn't answer. */
  | 'unreadable'
  /** Player bets close at kick-off, and so does everything in a league that is not bet on during play. */
  | 'closed'
  /** The last minutes of a basketball game. */
  | 'closing'
  /** The match is over and the result is being checked. */
  | 'waiting'
  /** Postponed or abandoned: money goes back. */
  | 'off'
  | 'Yes' | 'No' | 'Void'

export function stateOf(m: Match, b: Bet, at: number, now: number): BetState {
  if (b.status === 'Yes' || b.status === 'No' || b.status === 'Void') return b.status
  if (m.state === 'post') return m.finished ? 'waiting' : 'off'
  const player = isPlayerBet(b)
  if ((player || !OPEN_IN_PLAY[m.league]) && phaseOf(m, now) === 'live') return 'closed'
  if (m.closing) return 'closing'
  if (b.status === 'paused') return 'paused'
  if (!b.price) return m.pricesDown && !player ? 'unreadable' : 'unpriced'
  // Player prices are shared for hours; the server checks them when one is bought.
  return !player && now - at > MAX_AGE ? 'updating' : 'open'
}

// ---------- prices ----------

/** Chance of a side in whole percent: halfway between what it costs and what it sells for. */
export function chanceOf(b: Bet, yes = true): number | null {
  if (!b.price) return null
  const chance = Math.min(99, Math.max(1, Math.round(Number(b.price.yes.buy + b.price.yes.sell) / 200)))
  return yes ? chance : 100 - chance
}

/** 2% of what is paid or received, in hundredths of a percent. */
export const FEE = 200n
const ALL = 10_000n
/** The same whole-number sums as the contract, so the page never promises a different amount. */
export const sharesFor = (amount: bigint, price: bigint) => ((amount - (amount * FEE) / ALL) * ALL) / price
export function moneyFor(shares: bigint, price: bigint): bigint {
  const all = (shares * price) / ALL
  return all - (all * FEE) / ALL
}

// ---------- arranging ----------

export interface Side { bet: Bet; yes: boolean; name: string; team: Team | null }
/** Who can win. One basketball or NFL bet covers both teams: "No" on the home team is the away team. */
export function sidesOf(m: Match): Side[] {
  const bet = (pick: string) => m.bets.find((b) => b.pick === pick)
  const home = bet('home'), draw = bet('draw'), away = isTwoWay(m.league) ? home : bet('away')
  return [
    ...(home ? [{ bet: home, yes: true, name: m.home.short, team: m.home }] : []),
    ...(draw ? [{ bet: draw, yes: true, name: 'Draw', team: null }] : []),
    ...(away ? [{ bet: away, yes: away !== home, name: m.away.short, team: m.away }] : []),
  ]
}

/** The bet a match page starts with: the side that won, else who can win, else any bet on the match itself. */
export function topOf(m: Match): { bet: Bet; yes: boolean } | undefined {
  const sides = sidesOf(m), other = m.bets.find((b) => !isPlayerBet(b))
  return sides.find((s) => s.bet.status === (s.yes ? 'Yes' : 'No')) ?? sides[0] ?? (other && { bet: other, yes: true })
}

const TABS: [name: string, groups: string[]][] = [
  ['Players', ['To score', 'Assists', 'Shots on target', 'To be booked', 'Player points', 'Rebounds', 'Three-pointers']],
  ['Goals', ['Goals']],
  ['Points', ['Points']],
  ['Margin', ['Winning margin']],
  ['Half-time', ['Half-time']],
  ['Corners', ['Corners']],
]
export interface Tab { name: string; bets: Bet[] }
/** Everything besides who wins. A tab without bets is left out. */
export const tabsOf = (m: Match): Tab[] =>
  TABS.map(([name, groups]) => ({ name, bets: m.bets.filter((b) => groups.includes(b.group)) })).filter((t) => t.bets.length)

const KINDS: Record<string, [one: string, more: string]> = {
  goals: ['To score', 'goals'],
  shots: ['Shot on target', 'shots on target'],
  assists: ['Assist', 'assists'],
  cards: ['Booked', 'cards'],
  points: ['Points', ''],
  rebounds: ['Rebounds', ''],
  threes: ['Three-pointers', ''],
}
/** The kind of player bet: "To score", "2+ goals", "Points". */
export function kindOf(b: Bet, league: League): string {
  const [, stat, line] = /^player-\d+-([a-z]+)-([\d.]+)$/.exec(b.pick) ?? []
  const names = KINDS[stat]
  if (!names) return b.group
  if (league === 'NBA') return stat === 'assists' ? 'Assists' : names[0]
  return Number(line) < 1 ? names[0] : `${Math.ceil(Number(line))}+ ${names[1]}`
}
const ORDER = ['To score', '2+ goals', 'Shot on target', '2+ shots on target', 'Assist', '2+ assists', 'Booked', 'Points', 'Rebounds', 'Assists', 'Three-pointers']
const place = (kind: string) => (ORDER.includes(kind) ? ORDER.indexOf(kind) : ORDER.length)
const lineOf = (b: Bet) => Number(/-([\d.]+)$/.exec(b.pick)?.[1] ?? 0)

/** Player bets by kind, the best known players first: likeliest in football, highest line in basketball. */
export function kindsOf(bets: Bet[], league: League): Tab[] {
  const kinds = new Map<string, Bet[]>()
  for (const b of bets) kinds.set(kindOf(b, league), [...(kinds.get(kindOf(b, league)) ?? []), b])
  const chance = (b: Bet) => chanceOf(b) ?? -1
  return [...kinds].sort(([a], [b]) => place(a) - place(b)).map(([name, list]) => ({
    name,
    bets: list.sort((a, b) => (league === 'NBA' ? lineOf(b) - lineOf(a) : 0) || chance(b) - chance(a) || a.label.localeCompare(b.label)),
  }))
}

/** Finished matches leave the page a day after kick-off. */
const KEEP = 24 * 3600_000
/** The matches of one tab: the next one first, or the latest one first once they have started. */
export const inPhase = (matches: Match[], phase: Phase, now: number): Match[] =>
  matches
    .filter((m) => phaseOf(m, now) === phase && (phase !== 'finished' || now - m.kickoff * 1000 < KEEP))
    .sort((a, b) => (phase === 'upcoming' ? a.kickoff - b.kickoff : b.kickoff - a.kickoff) || a.id.localeCompare(b.id))

export interface Day { name: string; matches: Match[] }
/** Splits a sorted list by the day of kick-off, in the person's own time zone. */
export function byDay(matches: Match[], timeZone?: string): Day[] {
  const days = new Map<string, Match[]>()
  for (const m of matches) {
    const name = new Date(m.kickoff * 1000).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone })
    days.set(name, [...(days.get(name) ?? []), m])
  }
  return [...days].map(([name, list]) => ({ name, matches: list }))
}
