// What the pages show: coming matches with real prices, everything offered on
// one match, one live price, and the bets a person holds.
import { Contract, nativeToScVal, scValToNative, StrKey, xdr } from '@stellar/stellar-sdk'
import type { Holding, LiveBet } from '../src/contracts/live.js'
import { group, label, readPick, yesOutcome, type Group } from './bets.js'
import { liveReader } from './chain.js'
import { chain } from './env.js'
import { HttpError } from './http.js'
import { betKey, parseBetKey, refFor, type BetRef } from './live.js'
import { fetchMatch, fetchMatches, isLeague, LEAGUE_PATH, type League, type Match } from './match.js'
import { fetchMainOffers, fetchOffers, type Offer } from './offers.js'
import { fetchPrice, type BetPrice, type SidePrice } from './price.js'
import { inGroups, remember } from './remember.js'
import { server } from './send.js'

const DAYS_AHEAD = 5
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
const readBets = () => remember('chain-bets', 5_000, async (): Promise<LiveBet[]> => {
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

/** Bets we can still read; ones from an older format are left out. */
function refOf(b: LiveBet): BetRef | null {
  try { return parseBetKey(b.key) } catch { return null }
}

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
    const ref = refOf(b)
    if (!ref || ref.league !== match.league || ref.eventId !== match.eventId) continue
    out.push({
      pick: b.key.split(':')[2], group: group(ref.bet), label: label(ref.bet, match), question: b.question,
      id: b.id, status: statusOf(b), shares: { yes: b.yes, no: b.no }, price: null,
    })
  }
  return out
}

const isOpen = (m: Match, now = Date.now() / 1000) => m.state === 'pre' && now < m.kickoff
export const matchId = (m: Match) => `${m.league}:${m.eventId}`

/** Adds the bets to one match. It has no prices once it starts. */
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
  return { ...m, id: matchId(m), pricesDown, bets: joinBets(m, offers, await opened) }
}

/** Every match from the last day to five days ahead, with its winner bets. */
export async function listMatches(): Promise<ListedMatch[]> {
  const leagues = Object.keys(LEAGUE_PATH) as League[]
  const opened = chainBets()
  const lists = await Promise.all(leagues.map((l) => fetchMatches(l, DAYS_AHEAD)))
  const recent = lists.flat().filter((m) => m.state !== 'post' || Date.now() / 1000 - m.kickoff < KEEP)
  const listed = await inGroups(recent, AT_ONCE, (m) => withBets(m, fetchMainOffers, opened))
  return listed.sort((a, b) => a.kickoff - b.kickoff)
}

export function readMatchId(id: string): [League, string] {
  const m = /^([A-Z]+):(\d{1,12})$/.exec(id)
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
  if (!isOpen(match)) throw new HttpError(409, 'This match has started, so this bet is closed.', 'started')
  return fetchPrice(ref.slug, yesOutcome(ref.bet, match))
}

export interface HeldBet { id: bigint; question: string; match: string | null; pick: string | null; status: BetStatus; calledAt: bigint | null; hold: bigint; holding: Holding }

/** Stellar answers for at most this many entries at once. */
const MAX_ENTRIES = 200

/** Everything one address holds, read straight from the contract's storage. */
export async function betsOf(who: string): Promise<HeldBet[]> {
  if (!StrKey.isValidEd25519PublicKey(who)) throw new HttpError(400, 'That is not a Stellar address.')
  const bets = await readBets()
  const address = new Contract(chain.live).address().toScAddress()
  const owner = nativeToScVal(who, { type: 'address' })
  const keys = bets.map((b) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: address,
    key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Holding'), nativeToScVal(b.id, { type: 'u64' }), owner]),
    durability: xdr.ContractDataDurability.persistent,
  })))
  const groups: xdr.LedgerKey[][] = []
  for (let i = 0; i < keys.length; i += MAX_ENTRIES) groups.push(keys.slice(i, i + MAX_ENTRIES))
  const found = (await Promise.all(groups.map((g) => server.getLedgerEntries(...g)))).flatMap((r) => r.entries)
  const holdings = new Map<bigint, Holding>()
  for (const { val } of found) {
    if (val.type !== 'contractData') continue
    const [, id] = scValToNative(val.contractData.key) as [string, bigint, string]
    holdings.set(id, scValToNative(val.contractData.val) as Holding)
  }
  return bets.filter((b) => holdings.has(b.id)).map((b) => {
    const ref = refOf(b)
    return {
      id: b.id, question: b.question,
      match: ref && `${ref.league}:${ref.eventId}`, pick: ref && b.key.split(':')[2],
      status: statusOf(b), calledAt: b.status.tag === 'Called' ? b.status.values[1] : null, hold: b.hold,
      holding: holdings.get(b.id)!,
    }
  })
}
