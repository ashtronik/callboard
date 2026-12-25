// Live bets: checks the match and the real price, then signs that price for
// one person and one bet. The contract (contracts/live) enforces the rest.
import { createHash } from 'node:crypto'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import type { LiveBet } from '../src/contracts/live.js'
import { marketFor, pickOf, readPick, yesOutcome, type Bet } from './bets.js'
import { fetchPlayerOffer } from './bookmakers.js'
import { contractError, liveAs, liveReader } from './chain.js'
import { chain, env } from './env.js'
import { HttpError } from './http.js'
import { fetchMatch, isLeague, type League, type Match } from './match.js'
import { fetchPrice, type BetPrice } from './price.js'
import { signQuote, type Quote } from './quote.js'
import { sendTx } from './send.js'

/** Seconds a signed price lasts. A wallet pop-up needs longer than our server. */
const LIFE = { app: 20, wallet: 45 }
/** The price may move this much against the person after they saw it: 1¢. */
const MAX_MOVE = 100n

/** What a bet's on-chain `key` says: which match, which bet, and who prices it. */
export interface BetRef { league: League; eventId: string; bet: Bet; slug: string }

export const betKey = (r: BetRef) => [r.league, r.eventId, pickOf(r.bet), r.slug].join(':')

export function parseBetKey(key: string): BetRef {
  const m = /^([A-Z]+):(\d+):([a-z0-9.-]+):([a-z0-9-]+)$/.exec(key)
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

/** The price of a bet right now, from whoever prices it. */
export const priceOf = ({ bet, slug }: BetRef, match: Match): Promise<BetPrice> =>
  bet.kind === 'player' ? fetchPlayerOffer(match, bet) : fetchPrice(slug, yesOutcome(bet, match))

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
}

/** Same press by the same person, same number; nobody else can use it up. */
export const nonceFor = (who: string, request: string): bigint =>
  createHash('sha256').update(`${who}:${request}`).digest().readBigUInt64BE()

/** Decides if this trade can go ahead, and at what price. Pure, so it is easy to test. */
export function decide(t: TradeRequest, bet: LiveBet, match: Match, price: BetPrice, now: number): bigint {
  if (bet.status.tag === 'Paused') throw new HttpError(409, 'This bet is paused for a moment. Try again soon.', 'paused')
  if (bet.status.tag !== 'Open') throw new HttpError(409, 'This bet is closed.', 'closed')
  if (match.state !== 'pre' || now >= match.kickoff) throw new HttpError(409, 'This match has started, so this bet is closed.', 'started')
  const side = t.yes ? price.yes : price.no
  const real = t.buy ? side.buy : side.sell
  const worse = t.buy ? real - t.seen : t.seen - real
  if (worse > MAX_MOVE) throw new HttpError(409, `The price moved to ${cents(real)}. Check it and try again.`, 'price_moved')
  return real
}

export const cents = (price: bigint) => `${Number(price) / 100}¢`

export async function quoteFor(who: string, t: TradeRequest, life = LIFE.wallet): Promise<{ quote: Quote; sig: Buffer }> {
  if (!StrKey.isValidEd25519PublicKey(who)) throw new HttpError(400, 'That is not a Stellar address.')
  const bet = await getBet(t.bet)
  const ref = parseBetKey(bet.key)
  const match = await fetchMatch(ref.league, ref.eventId)
  const price = await priceOf(ref, match)
  const now = Math.floor(Date.now() / 1000)
  const quote: Quote = {
    contract: chain.live,
    who,
    id: t.bet,
    buy: t.buy,
    yes: t.yes,
    qty: t.qty,
    price: decide(t, bet, match, price, now),
    round: bet.round,
    until: BigInt(now + life),
    nonce: nonceFor(who, t.request),
  }
  return { quote, sig: signQuote(Keypair.fromSecret(env.livePriceSecret), quote) }
}

/** Places a trade from a signed-in person's app wallet. */
export async function trade(app: Keypair, t: TradeRequest) {
  const { quote, sig } = await quoteFor(app.publicKey(), t, LIFE.app)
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

const MESSAGES: Record<number, [status: number, message: string, code: string]> = {
  3: [409, "You don't have enough tUSD for this bet.", 'low_balance'],
  101: [404, 'No such bet.', 'not_found'],
  103: [409, 'This bet is closed.', 'closed'],
  104: [409, 'That price ran out. Try again.', 'price_expired'],
  105: [409, 'The match just changed, so that price was cancelled. Try again.', 'price_cancelled'],
  106: [409, 'This bet was already placed.', 'already_placed'],
  107: [409, "This bet is too big for us to cover right now. Try a smaller amount.", 'reserve_full'],
  108: [409, 'This side is full right now. Try a smaller amount.', 'side_full'],
  109: [400, 'The most you can bet at once is 100 tUSD.', 'too_big'],
  110: [409, "You don't have that many shares to sell.", 'few_shares'],
}

/** Contract refusals in plain words; anything else stays an unknown error. */
export function plainError(e: unknown): unknown {
  const known = MESSAGES[contractError(e) ?? 0]
  return known ? new HttpError(...known) : e
}
