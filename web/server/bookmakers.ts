// Prices for player bets, from bookmakers (https://the-odds-api.com). Their
// prices include their profit, so it is taken out before we quote anything.
import { ODDS_SPORT, sameTeam } from '../../estimate/index.mjs'
import { group, pickOf, STATS, type Group, type PlayerBet, type Stat } from './bets.js'
import { HttpError } from './http.js'
import type { League, Match } from './match.js'
import { fetchPlayers, findPlayer, playerLabel, playerQuestion, type Player } from './players.js'
import { noPrice, type BetPrice, type SidePrice } from './price.js'
import { forget, remember } from './remember.js'

export interface PlayerOffer {
  pick: string
  group: Group
  label: string
  question: string
  player: Player
  /** How many bookmakers the price comes from. 0 = worked out from the price for one goal. */
  books: number
  yes: SidePrice
  no: SidePrice
}

/** What The Odds API calls each kind of bet. One credit buys one per match. */
const MARKET: Partial<Record<League, Partial<Record<Stat, string>>>> = {
  EPL: { goals: 'player_goal_scorer_anytime', assists: 'player_assists', shots: 'player_shots_on_target', cards: 'player_to_receive_card' },
  NBA: { points: 'player_points', rebounds: 'player_rebounds', assists: 'player_assists', threes: 'player_threes' },
}
/** Betting exchanges are left out: this early they hardly trade on players. */
const EXCHANGE = /_ex_|^(matchbook|smarkets)/

/**
 * Football bookmakers quote only one side, so their profit can't be read off
 * the price. Fair chance = bookmaker chance to this power, measured on 6
 * matches against what happened in 160 matches this season (Dec 25, 2026).
 */
const POWER: Partial<Record<Stat, number>> = { goals: 1.35, cards: 1.21, assists: 1.39, shots: 1.61 }
/** Bookmakers needed. Only one of them prices assists and shots on target. */
const NEED: Partial<Record<League, Partial<Record<Stat, number>>>> = {
  EPL: { goals: 3, cards: 2, assists: 1, shots: 1 },
  NBA: { points: 3, rebounds: 3, assists: 3, threes: 3 },
}
const LOWEST = 0.05
const HIGHEST = 0.95
/** A bookmaker's price is ignored once it is this much older than the answer. */
const BOOK_AGE = 30 * 60_000

interface Quote { name?: string; description?: string; price?: number; point?: number }
export interface OddsEvent {
  id?: string
  home_team?: string
  away_team?: string
  commence_time?: string
  bookmakers?: { key?: string; markets?: { key?: string; last_update?: string; outcomes?: Quote[] }[] }[]
}

const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b), n = s.length
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2
}

/** William Hill's "Over 1" shots means 2 or more, the same as "Over 1.5". */
const footballLine = (q: Quote) => (q.point === undefined ? 0.5 : Number.isInteger(q.point) ? q.point + 0.5 : q.point)

/** Our two prices around a fair chance: wider when we know less. */
export function around(fair: number, sure: boolean): { yes: SidePrice; no: SidePrice } | null {
  if (!(fair >= LOWEST && fair <= HIGHEST)) return null
  const swing = fair * (1 - fair)
  const gap = sure ? Math.max(0.005, swing * 0.1) : Math.max(0.01, swing * 0.2)
  // Whole cents, rounded in the reserve's favour.
  const buy = BigInt(Math.ceil((fair + gap) * 100 - 1e-9)) * 100n
  const sell = BigInt(Math.floor((fair - gap) * 100 + 1e-9)) * 100n
  return { yes: { buy, sell }, no: { buy: 10_000n - sell, sell: 10_000n - buy } }
}

/** Fair chances by player and line, with how many bookmakers agree on each. */
type Fair = Map<string, { player: Player; line: string; chance: number; books: number }>

function readFair(league: League, stat: Stat, event: OddsEvent, players: Player[], at: number): Fair {
  /** Per player and line: each bookmaker's chance, or null if it gave two. */
  const seen = new Map<string, { player: Player; line: number; books: Map<string, number | null> }>()
  for (const book of event.bookmakers ?? []) {
    if (!book.key || EXCHANGE.test(book.key)) continue
    const market = book.markets?.find((m) => m.key === MARKET[league]?.[stat])
    if (!market || !(at - Date.parse(market.last_update ?? '') <= BOOK_AGE)) continue
    const quotes = (market.outcomes ?? []).filter((q) => q.description && typeof q.price === 'number' && q.price > 1)
    for (const q of quotes) {
      if (q.name !== (league === 'NBA' || q.point !== undefined ? 'Over' : 'Yes')) continue
      const line = league === 'NBA' ? q.point ?? 0 : footballLine(q)
      if (line % 1 !== 0.5) continue
      let chance = 1 / q.price!
      if (league === 'NBA') {
        const under = quotes.filter((u) => u.name === 'Under' && u.description === q.description && u.point === q.point)
        if (under.length !== 1) continue
        chance /= chance + 1 / under[0].price!
      }
      const player = findPlayer(q.description!, players)
      if (!player) continue
      const key = `${player.id}-${line}`
      const entry = seen.get(key) ?? { player, line, books: new Map() }
      const before = entry.books.get(book.key)
      entry.books.set(book.key, before === undefined || before === chance ? chance : null)
      seen.set(key, entry)
    }
  }
  const out: Fair = new Map()
  for (const [key, { player, line, books }] of seen) {
    const chances = [...books.values()].filter((c) => c !== null)
    if (chances.length < (NEED[league]?.[stat] ?? Infinity)) continue
    out.set(key, { player, line: String(line), chance: median(chances) ** (league === 'NBA' ? 1 : POWER[stat]!), books: chances.length })
  }
  return out
}

/** The most even line that most bookmakers quote, for each player. */
function mainLines(fair: Fair): Fair {
  const best: Fair = new Map()
  for (const f of fair.values()) {
    const b = best.get(f.player.id)
    const closer = b && Math.abs(f.chance - 0.5) < Math.abs(b.chance - 0.5)
    if (!b || f.books > b.books || (f.books === b.books && closer)) best.set(f.player.id, f)
  }
  return best
}

/** Chance of two or more goals for someone with this chance of scoring. */
export const twoOrMore = (one: number) => 1 - (1 - one) * (1 - Math.log(1 - one))

/** Football lines we have measured against real matches. */
const LINES = new Set(['0.5', '1.5'])

/** Every bet of one kind that a match's bookmaker prices support. */
export function readPlayerOffers(match: Match, stat: Stat, event: OddsEvent, players: Player[], at: number): PlayerOffer[] {
  const { league } = match
  const fair = readFair(league, stat, event, players, at)
  const rows = [...(league === 'NBA' ? mainLines(fair) : fair).values()].filter((f) => league === 'NBA' || LINES.has(f.line))
  if (league === 'EPL' && stat === 'goals')
    for (const f of [...rows]) rows.push({ ...f, line: '1.5', chance: twoOrMore(f.chance), books: 0 })
  return rows
    .sort((a, b) => Number(a.line) * Number(league === 'EPL') - Number(b.line) * Number(league === 'EPL') || b.chance - a.chance)
    .flatMap(({ player, line, chance, books }) => {
      const price = around(chance, books >= 3)
      const bet: PlayerBet = { kind: 'player', id: player.id, stat, line }
      return price ? [{
        pick: pickOf(bet), group: group(bet), label: playerLabel(bet, league, player), question: playerQuestion(bet, match, player), player, books, ...price,
      }] : []
    })
}

// ---------- asking, without running out of credits ----------

const MONTHLY = 500
/** Credits that may be spent ahead of an even pace through the month. */
const BURST = 100

/** The credits that must be left at this moment, so the month never runs dry. */
export function keepBack(now: number): number {
  const d = new Date(now)
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
  return Math.max(0, Math.round((MONTHLY * (end - now)) / (end - start)) - BURST)
}

async function odds(path: string): Promise<{ body: unknown; left: number }> {
  const key = process.env.ODDS_API_KEY
  if (!key) throw new Error('odds: no key')
  const res = await fetch(`https://api.the-odds-api.com/v4/sports${path}${path.includes('?') ? '&' : '?'}apiKey=${encodeURIComponent(key)}`, {
    signal: AbortSignal.timeout(6_000),
  })
  // The address holds the key, so only the status may reach the log.
  if (!res.ok) throw new Error(`odds ${res.status}`)
  return { body: await res.json(), left: Number(res.headers.get('x-requests-remaining') ?? NaN) }
}

/** Credits left. Asking is free. */
const creditsLeft = () => remember('odds:left', 60_000, async () => (await odds('')).left)

/** The Odds API's id of a match. Asking is free. */
async function eventId(match: Match): Promise<string> {
  const events = await remember(`odds:events:${match.league}`, 3_600_000, async () =>
    (await odds(`/${ODDS_SPORT[match.league as 'EPL' | 'NBA']}/events`)).body as OddsEvent[])
  const found = events.filter((e) => e.id && sameTeam(e.home_team ?? '', match.home.name) && sameTeam(e.away_team ?? '', match.away.name)
    && Math.abs(Date.parse(e.commence_time ?? '') / 1000 - match.kickoff) <= 3 * 3600)
  if (found.length !== 1) throw noPrice()
  return found[0].id!
}

const HOUR = 3_600_000
/** Bookmakers have player prices from about this long before the start. A league that is not here has no player bets and never costs a credit. */
const OPENS: Partial<Record<League, number>> = { EPL: 48 * HOUR, NBA: 24 * HOUR }
const opens = (m: Match) => OPENS[m.league] ?? 0
/** A price to look at may be this old, and one to buy at this old. */
export const maxAge = (toStart: number, buying: boolean) =>
  buying ? (toStart > 3 * HOUR ? HOUR : 10 * 60_000) : toStart > 12 * HOUR ? 6 * HOUR : toStart > 3 * HOUR ? 3 * HOUR : HOUR

interface Answer { event: OddsEvent; at: number }

/** One kind of bet on one match, no older than it may be. Costs one credit. */
async function market(match: Match, stat: Stat, buying: boolean): Promise<Answer> {
  const toStart = match.kickoff * 1000 - Date.now()
  if (match.state !== 'pre' || toStart <= 0) throw new HttpError(409, 'This match has started, so this bet is closed.', 'started')
  if (toStart > opens(match)) throw noPrice()
  const key = `odds:${match.league}:${match.eventId}:${stat}`
  const load = () => remember(key, 6 * HOUR, async (): Promise<Answer> => {
    const id = await eventId(match)
    const left = await creditsLeft()
    if (!(left > keepBack(Date.now()))) throw new Error(`odds: saving credits, ${left} left`)
    const region = match.league === 'NBA' ? 'us' : 'uk'
    const { body } = await odds(`/${ODDS_SPORT[match.league as 'EPL' | 'NBA']}/events/${id}/odds?regions=${region}&markets=${MARKET[match.league]?.[stat]}&oddsFormat=decimal`)
    return { event: body as OddsEvent, at: Date.now() }
  })
  const kept = await load()
  if (Date.now() - kept.at <= maxAge(toStart, buying)) return kept
  forget(key)
  return load()
}

const offers = async (match: Match, stat: Stat, buying: boolean) => {
  const [{ event, at }, players] = await Promise.all([market(match, stat, buying), fetchPlayers(match)])
  return { list: readPlayerOffers(match, stat, event, players, at), at }
}

export interface PlayerOffers {
  offers: PlayerOffer[]
  /** Some kinds of bet could not be read. */
  missing: boolean
  /** When the oldest of these prices was read, and until when they may be shown. */
  at: number
  until: number
}

/** Every player bet on one match. Kinds that can't be read are left out. */
export async function fetchPlayerOffers(match: Match): Promise<PlayerOffers> {
  const now = Date.now(), start = match.kickoff * 1000
  if (match.state !== 'pre' || start <= now) return { offers: [], missing: false, at: now, until: now }
  if (start - now > opens(match)) return { offers: [], missing: false, at: now, until: start - opens(match) }
  const found = await Promise.allSettled(STATS[match.league].map((s) => offers(match, s, false)))
  for (const f of found) if (f.status === 'rejected') console.error('player bets missing', match.league, match.eventId, f.reason)
  const read = found.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []))
  const at = Math.min(now, ...read.map((r) => r.at))
  return { offers: read.flatMap((r) => r.list), missing: read.length < found.length, at, until: Math.min(start, at + maxAge(start - now, false)) }
}

/** One player bet with a price fresh enough to buy at. */
export async function fetchPlayerOffer(match: Match, bet: PlayerBet): Promise<PlayerOffer & BetPrice> {
  let found: Awaited<ReturnType<typeof offers>>
  try {
    found = await offers(match, bet.stat, true)
  } catch (e) {
    if (e instanceof HttpError) throw e
    console.error('player price failed', match.league, match.eventId, pickOf(bet), e)
    throw noPrice()
  }
  const offer = found.list.find((o) => o.pick === pickOf(bet))
  if (!offer) throw noPrice()
  return { ...offer, at: found.at }
}
