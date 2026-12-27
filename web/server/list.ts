// What the pages show: coming matches with real prices, everything offered on
// one match, one live price, and the bets a person holds.
import { StrKey } from '@stellar/stellar-sdk'
import type { Holding, LiveBet } from '../src/contracts/live.js'
import { group, label, readPick, STATS, type Group } from './bets.js'
import { fetchPlayerOffers } from './bookmakers.js'
import { liveReader, readHoldings } from './chain.js'
import { HttpError } from './http.js'
import { betKey, inPlay, mustBeOpen, priceOf, refFor, refOf } from './live.js'
import { fetchMatch, fetchMatches, isLeague, LEAGUE_PATH, type League, type Match } from './match.js'
import { fetchMainOffers, fetchOffers, type Offer } from './offers.js'
import { fetchSquad, type Player } from './players.js'
import { KEPT_FOR, type BetPrice, type SidePrice } from './price.js'
import { inGroups, remember } from './remember.js'

const DAYS_AHEAD = 7
/** Finished matches stay on the list for a day. */
const KEEP = 24 * 3600
const AT_ONCE = 20

export type BetStatus = 'open' | 'paused' | 'Yes' | 'No' | 'Void'

export interface ListedBet {
  pick: string
  group: Group
  label: string
  question: string
  /** Its number on Stellar, once somebody has bought it. */
  id: bigint | null
  status: BetStatus
  /** Shares held on each side. */
  shares: { yes: bigint; no: bigint }
  /** Real prices, or null when there is no price to offer now. */
  price: { yes: SidePrice; no: SidePrice } | null
  /** Who the bet is about, for a bet on a player that has a price. */
  player?: Player
  /** How many bookmakers that price comes from. 0 = worked out from the price for one goal. */
  books?: number
}

export interface ListedMatch extends Match {
  id: string
  bets: ListedBet[]
  /** True when prices could not be read, which is not the same as having none. */
  pricesDown: boolean
}

export const statusOf = (b: LiveBet): BetStatus =>
  b.status.tag === 'Called' ? b.status.values[0].tag : b.status.tag === 'Paused' ? 'paused' : 'open'

/** Every bet opened on Stellar, oldest first. */
export const readBets = () => remember('chain-bets', 5_000, async (): Promise<LiveBet[]> => {
  const live = liveReader()
  const count = Number((await live.count()).result)
  const pages: Promise<LiveBet[]>[] = []
  for (let start = 1; start <= count; start += 50) pages.push(live.bets({ start: BigInt(start), limit: 50 }).then((t) => t.result))
  return (await Promise.all(pages)).flat()
})

/** The same for a page that must still show prices when Stellar is slow to answer. */
const chainBets = () => readBets().catch((e: unknown) => {
  console.error('bets on Stellar not read', e)
  return [] as LiveBet[]
})

const EMPTY = { yes: 0n, no: 0n }

/** Joins what the market offers with what is already open on Stellar. */
export function joinBets(match: Match, offers: Offer[], opened: LiveBet[]): ListedBet[] {
  const left = new Map(opened.map((b) => [b.key, b]))
  const out: ListedBet[] = offers.map((o) => {
    const bet = readPick(o.pick, match.league)
    const ref = bet && refFor(match, bet)
    const key = ref ? betKey(ref) : ''
    const on = left.get(key)
    left.delete(key)
    const status = on ? statusOf(on) : 'open'
    return {
      pick: o.pick, group: o.group, label: o.label, question: o.question,
      id: on?.id ?? null, status,
      shares: on ? { yes: on.yes, no: on.no } : EMPTY,
      price: status === 'open' ? { yes: o.yes, no: o.no } : null,
    }
  })
  // Bets people already hold stay visible when their price goes away.
  for (const b of left.values()) {
    const ref = refOf(b.key)
    if (!ref || ref.league !== match.league || ref.eventId !== match.eventId) continue
    out.push({
      pick: b.key.split(':')[2], group: group(ref.bet),
      // A player's name is only in the question: "Bukayo Saka to score v Chelsea".
      label: ref.bet.kind === 'player' ? b.question.slice(0, b.question.lastIndexOf(' v ')) : label(ref.bet, match),
      question: b.question,
      id: b.id, status: statusOf(b), shares: { yes: b.yes, no: b.no }, price: null,
    })
  }
  return out
}

/** Bets on the match itself stay open until it ends. */
const isOpen = (m: Match) => m.state !== 'post'
export const matchId = (m: Match) => `${m.league}:${m.eventId}`

/**
 * During play the prices in a match's list of markets can be minutes old, and
 * nothing in it says so (measured Dec 26, 2026: 73¢ listed, 63¢ on the market).
 * So who wins is read from its own market. Other bets are read when opened.
 */
async function freshWinner(m: Match, bets: ListedBet[]): Promise<ListedBet[]> {
  if (!isOpen(m) || !inPlay(m)) return bets
  return Promise.all(bets.map(async (b) => {
    const bet = b.group === 'Result' && b.price ? readPick(b.pick, m.league) : null
    const ref = bet && refFor(m, bet)
    if (!ref) return b
    try {
      const { yes, no } = await priceOf(ref, m, KEPT_FOR)
      return { ...b, price: { yes, no } }
    } catch {
      // Already logged. No price is better than an old one.
      return { ...b, price: null }
    }
  }))
}

/** Adds the bets to one match. It has no prices once it is over. */
async function withBets(m: Match, load: (m: Match) => Promise<Offer[]>, opened: Promise<LiveBet[]>): Promise<ListedMatch> {
  let offers: Offer[] = []
  let pricesDown = false
  if (isOpen(m)) {
    try {
      offers = await load(m)
    } catch (e) {
      pricesDown = true
      console.error('prices failed for', matchId(m), e)
    }
  }
  return { ...m, id: matchId(m), pricesDown, bets: await freshWinner(m, joinBets(m, offers, await opened)) }
}

/** Every match from the last day to a week ahead, with its winner bets. */
export async function listMatches(): Promise<ListedMatch[]> {
  const leagues = Object.keys(LEAGUE_PATH) as League[]
  const opened = chainBets()
  const lists = await Promise.all(leagues.map((l) => fetchMatches(l, DAYS_AHEAD)))
  const recent = lists.flat().filter((m) => m.state !== 'post' || Date.now() / 1000 - m.kickoff < KEEP)
  const listed = await inGroups(recent, AT_ONCE, (m) => withBets(m, fetchMainOffers, opened))
  return listed.sort((a, b) => a.kickoff - b.kickoff)
}

export interface Names {
  /** ESPN's number and name of everyone in a squad, by team: "EPL:359". */
  teams: Record<string, [id: string, name: string][]>
  /** True when a squad could not be read. */
  missing: boolean
}

/** Everyone who plays in the coming matches of leagues with player bets, so a typed name can find its match. */
export async function listNames(): Promise<Names> {
  const leagues = (Object.keys(LEAGUE_PATH) as League[]).filter((l) => STATS[l].length)
  const matches = (await Promise.all(leagues.map((l) => fetchMatches(l, DAYS_AHEAD)))).flat().filter(isOpen)
  const teams = new Map(matches.flatMap((m) => [m.home, m.away].map((t) => [`${m.league}:${t.id}`, [m.league, t.id] as const])))
  const read = await inGroups([...teams], AT_ONCE, async ([key, [league, id]]) => {
    try {
      return [key, (await fetchSquad(league, id)).map((p): [string, string] => [p.id, p.name])] as const
    } catch (e) {
      console.error('squad not read', key, e)
      return null
    }
  })
  const found = read.filter((r) => r !== null)
  return { teams: Object.fromEntries(found), missing: found.length < read.length }
}

export function readMatchId(id: string): [League, string] {
  const m = /^([A-Z][A-Z0-9]*):([1-9]\d{0,11})$/.exec(id)
  if (!m || !isLeague(m[1])) throw new HttpError(404, 'No such match.')
  return [m[1], m[2]]
}

/** One match with everything offered on it. */
export async function listMatch(id: string): Promise<ListedMatch> {
  const opened = chainBets()
  return withBets(await fetchMatch(...readMatchId(id)), fetchOffers, opened)
}

/** The live price of one bet, read from its market now. */
export async function livePrice(id: string, pick: string): Promise<BetPrice> {
  const [league, eventId] = readMatchId(id)
  const bet = readPick(pick, league)
  const match = await fetchMatch(league, eventId)
  const ref = bet && refFor(match, bet)
  if (!ref) throw new HttpError(404, 'No such bet.')
  mustBeOpen(ref.bet, match)
  return priceOf(ref, match, KEPT_FOR)
}

/**
 * Player prices are shared until they are too old to show. Each copy of this
 * server has its own memory, so without this every copy would pay for them.
 */
export const playersFor = (down: boolean, ms: number) => (down ? 300 : Math.min(6 * 3_600, Math.max(60, Math.ceil(ms / 1_000))))

/**
 * The player bets on one match, which cost credits to price. They are asked
 * for on their own, so their answer can be shared for much longer.
 */
export async function listPlayers(id: string): Promise<{ bets: ListedBet[]; pricesDown: boolean; at: number; until: number }> {
  const match = await fetchMatch(...readMatchId(id))
  const { offers, missing, at, until } = await fetchPlayerOffers(match)
  const people = new Map(offers.map((o) => [o.pick, { player: o.player, books: o.books }]))
  const bets = joinBets(match, offers, await chainBets()).filter((b) => people.has(b.pick))
  return { bets: bets.map((b) => ({ ...b, ...people.get(b.pick) })), pricesDown: missing, at, until }
}

export interface HeldBet { id: bigint; question: string; match: string | null; pick: string | null; status: BetStatus; calledAt: bigint | null; hold: bigint; holding: Holding }

/** Every bet one address made, running and finished, from the contract's storage. */
export async function betsOf(who: string): Promise<HeldBet[]> {
  if (!StrKey.isValidEd25519PublicKey(who)) throw new HttpError(400, 'That is not a Stellar address.')
  const bets = await readBets()
  const holdings = await readHoldings(bets.map((b) => ({ id: b.id, who })))
  return bets.flatMap((b, i) => {
    const ref = refOf(b.key), holding = holdings[i]
    return holding ? [{
      id: b.id, question: b.question,
      match: ref && `${ref.league}:${ref.eventId}`, pick: ref && b.key.split(':')[2],
      status: statusOf(b), calledAt: b.status.tag === 'Called' ? b.status.values[1] : null, hold: b.hold,
      holding,
    }] : []
  })
}
