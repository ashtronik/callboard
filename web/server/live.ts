// Live bets: checks the match and the real price, then signs that price for
// one person and one bet. The contract (contracts/live) enforces the rest.
// During play somebody may see a goal before the price moves, so the server
// waits after the press, takes a price newer than that, and checks the score.
import { createHash } from 'node:crypto'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import type { LiveBet } from '../src/contracts/live.js'
import { APP_LIFE, isFootball, LIVE_ERRORS, OPEN_IN_PLAY, worstPrice } from '../src/lib/liveRules.js'
import { marketFor, pickOf, readPick, yesOutcome, type Bet } from './bets.js'
import { fetchPlayerOffer } from './bookmakers.js'
import { contractError, liveAs, liveReader } from './chain.js'
import { chain, env } from './env.js'
import { HttpError } from './http.js'
import { fetchMatch, isLeague, type League, type Match } from './match.js'
import { fetchPrice, fetchPriceAfter, type BetPrice } from './price.js'
import { signQuote, type Quote } from './quote.js'
import { sendTx } from './send.js'

/** Seconds a signed price lasts. A wallet pop-up needs longer than our server. */
const LIFE = { app: APP_LIFE, wallet: 45 }
/**
 * How long a live bet waits after the press before its price is taken.
 * Measured on Spurs at Knicks, Dec 25, 2026: a basket was in the price after
 * about 6 s. Seeing it first was then worth 0.5¢, less than the fee and the
 * gap between buying and selling. Waiting up to 15 s changed little.
 */
export const LIVE_WAIT = 6_000

/** What a bet's on-chain `key` says: which match, which bet, and who prices it. */
export interface BetRef { league: League; eventId: string; bet: Bet; slug: string }

export const betKey = (r: BetRef) => [r.league, r.eventId, pickOf(r.bet), r.slug].join(':')

export function parseBetKey(key: string): BetRef {
  const m = /^([A-Z][A-Z0-9]*):(\d+):([a-z0-9.-]+):([a-z0-9-]+)$/.exec(key)
  const bet = m && isLeague(m[1]) ? readPick(m[3], m[1]) : null
  if (!m || !bet) throw new HttpError(404, 'No such bet.')
  return { league: m[1] as League, eventId: m[2], bet, slug: m[4] }
}

/** The same, or null for a bet from an older format. */
export function refOf(key: string): BetRef | null {
  try { return parseBetKey(key) } catch { return null }
}

/** The key a bet on this match has, opened or not. */
export function refFor(match: Match, bet: Bet): BetRef | null {
  const slug = bet.kind === 'player' ? 'bookmakers' : marketFor(bet, match)
  return slug === null ? null : { league: match.league, eventId: match.eventId, bet, slug }
}

/** The price of a bet right now, from whoever prices it. `within`: see fetchPrice. */
export const priceOf = ({ bet, slug }: BetRef, match: Match, within?: number): Promise<BetPrice> =>
  bet.kind === 'player' ? fetchPlayerOffer(match, bet) : fetchPrice(slug, yesOutcome(bet, match), within)

/** Closed for good: over, called off, or a bet that is not offered during play. */
const started = () => new HttpError(409, 'This match has started, so this bet is closed.', 'started')

const matchChanged = () => new HttpError(409, 'The match just changed. Check the new price and try again.', 'match_changed')

/** Nobody can buy or sell a bet that is over, is near the end of a game, or is not offered once play starts. */
export function mustBeOpen(bet: Bet, match: Match): void {
  if (match.state === 'post' || (bet.kind === 'player' && inPlay(match))) throw started()
  if (!OPEN_IN_PLAY[match.league] && inPlay(match)) throw new HttpError(409, `${match.league === 'NFL' ? 'NFL' : 'Football'} bets close at kick-off. The result is paid by itself.`, 'started')
  if (match.closing) throw new HttpError(409, 'Bets close for the last 5 minutes of a basketball game. The result is paid by itself.', 'closing')
}

/** True from kick-off, also while the score source still says "not started". */
export const inPlay = (m: Match, now = Date.now() / 1000) => m.state === 'in' || (m.state === 'pre' && now >= m.kickoff)

/** True when what this bet is about may have changed between two looks. */
export function changed(bet: Bet, a: Match, b: Match): boolean {
  if (a.state !== b.state && b.state === 'post') return true
  // In basketball the score changes all the time, and a new price has it in.
  if (!isFootball(a.league)) return false
  const corner = bet.kind === 'over' && bet.what === 'corners' && a.corners !== b.corners
  return corner || a.home.score !== b.home.score || a.away.score !== b.away.score || a.reds !== b.reds
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The match and the price for one trade. During play both are newer than the press. */
export async function look(ref: BetRef, ownWallet: boolean): Promise<{ match: Match; price: BetPrice }> {
  const match = await fetchMatch(ref.league, ref.eventId)
  mustBeOpen(ref.bet, match)
  if (!inPlay(match)) {
    const price = await priceOf(ref, match)
    // Reading a price takes seconds, and the match can start in them.
    if (inPlay(match)) {
      mustBeOpen(ref.bet, match)
      throw matchChanged()
    }
    return { match, price }
  }
  if (ref.bet.kind === 'player') throw started()
  // A price handed to an outside wallet could be held while watching the match.
  if (!ownWallet) throw new HttpError(409, 'During a match, bets are placed from your Callboard account. Sign in to continue.', 'account_only')
  await wait(LIVE_WAIT)
  const price = await fetchPriceAfter(ref.slug, yesOutcome(ref.bet, match), Date.now())
  const later = await fetchMatch(ref.league, ref.eventId)
  if (later.closing) mustBeOpen(ref.bet, later)
  if (changed(ref.bet, match, later)) throw matchChanged()
  return { match, price }
}

export interface TradeRequest {
  bet: bigint
  buy: boolean
  yes: boolean
  /** Buying: tUSD to spend. Selling: shares to sell. 7 decimals. */
  qty: bigint
  /** The price the person was looking at when they pressed the button. */
  seen: bigint
  /** Made once per press, and repeated on a retry, so it can only count once. */
  request: string
  /** No price is signed after this moment, so the page knows when a lost bet can no longer happen. */
  before: number
}

/** Same press by the same person, same number; nobody else can use it up. */
export const nonceFor = (who: string, request: string): bigint =>
  createHash('sha256').update(`${who}:${request}`).digest().readBigUInt64BE()

/** Decides if this trade can go ahead, and at what price. Pure, so it is easy to test. */
export function decide(t: TradeRequest, bet: LiveBet, match: Match, price: BetPrice, now: number): bigint {
  if (bet.status.tag === 'Paused') throw new HttpError(409, 'This bet is paused for a moment. Try again soon.', 'paused')
  if (bet.status.tag !== 'Open') throw new HttpError(409, 'This bet is closed.', 'closed')
  if (match.state === 'post') throw new HttpError(409, 'This match is over, so this bet is closed.', 'started')
  const side = t.yes ? price.yes : price.no
  const real = t.buy ? side.buy : side.sell
  const worst = worstPrice(t.buy, t.seen, inPlay(match, now))
  if (t.buy ? real > worst : real < worst) throw new HttpError(409, `The price moved to ${cents(real)}. Check it and try again.`, 'price_moved', real)
  return real
}

export const cents = (price: bigint) => `${Number(price) / 100}¢`

export async function quoteFor(who: string, t: TradeRequest, ownWallet = false): Promise<{ quote: Quote; sig: Buffer }> {
  if (!StrKey.isValidEd25519PublicKey(who)) throw new HttpError(400, 'That is not a Stellar address.')
  const bet = await getBet(t.bet)
  const ref = parseBetKey(bet.key)
  const { match, price } = await look(ref, ownWallet)
  if (Date.now() > t.before) throw new HttpError(503, 'That took too long, so nothing was placed. Try again.', 'slow')
  const now = Math.floor(Date.now() / 1000)
  const until = now + (ownWallet ? LIFE.app : LIFE.wallet)
  const quote: Quote = {
    contract: chain.live,
    who,
    id: t.bet,
    buy: t.buy,
    yes: t.yes,
    qty: t.qty,
    price: decide(t, bet, match, price, now),
    round: bet.round,
    // A price from before the match is worth nothing once it starts.
    until: BigInt(inPlay(match, now) ? until : Math.min(until, match.kickoff - 1)),
    nonce: nonceFor(who, t.request),
  }
  return { quote, sig: signQuote(Keypair.fromSecret(env.livePriceSecret), quote) }
}

/** Places a trade from a signed-in person's app wallet. */
export async function trade(app: Keypair, t: TradeRequest) {
  const { quote, sig } = await quoteFor(app.publicKey(), t, true)
  const live = liveAs(app)
  // The transaction dies with the price, so nothing can land later.
  const limit = { timeoutInSeconds: LIFE.app + 10 }
  try {
    const sent = await sendTx(() => (t.buy ? live.buy({ quote, sig }, limit) : live.sell({ quote, sig }, limit)))
    return { price: quote.price, received: sent.result, hash: sent.hash }
  } catch (e) {
    throw plainError(e)
  }
}

async function getBet(id: bigint): Promise<LiveBet> {
  try {
    return (await liveReader().bet({ id })).result
  } catch (e) {
    throw plainError(e)
  }
}

/** Contract refusals in plain words; anything else stays an unknown error. */
export function plainError(e: unknown): unknown {
  const known = LIVE_ERRORS[contractError(e) ?? 0]
  return known ? new HttpError(...known) : e
}
