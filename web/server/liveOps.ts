// The operator's side of live bets: open them, pause them, call the result and
// pay people. settle.ts decides when to call and pay. This runs with the
// operator key, so a person's request can only open a bet we offer.
import { Keypair } from '@stellar/stellar-sdk'
import type { Outcome } from '../src/contracts/live.js'
import { holdFor, question, readPick } from './bets.js'
import { fetchPlayerOffer } from './bookmakers.js'
import { contractError, liveAs, liveReader, tusdBalance, type Held } from './chain.js'
import { env } from './env.js'
import { HttpError } from './http.js'
import { betKey, inPlay, priceOf, refFor } from './live.js'
import { fetchMatch, type League } from './match.js'
import { fetchOffers } from './offers.js'
import { noPrice } from './price.js'
import { sendTx } from './send.js'

const HOUR = 3600
/** Unplayed matches refund everyone after this long. */
export const REFUND_AFTER = 48 * HOUR
/** The contract's AlreadyExists. */
const ALREADY_OPEN = 113

const operator = () => liveAs(Keypair.fromSecret(env.liveOperatorSecret))

/** Id of an opened bet, or 0. */
export const findBet = async (key: string): Promise<bigint> => (await liveReader().find({ key })).result

/** The person a new bet is opened for. They must be able to pay for it. */
export interface Buyer { who: string; amount: bigint }

/**
 * Opens a bet for a match that is not over, only if it has a real price right
 * now. Returns the bet's id, also if it was already open. Bets are opened
 * when the first person buys them, so nothing is paid for bets nobody wants.
 */
export async function openBet(league: League, eventId: string, pick: string, buyer?: Buyer): Promise<{ id: bigint; hash: string }> {
  const bet = readPick(pick, league)
  if (!bet) throw new HttpError(404, 'No such bet.')
  const match = await fetchMatch(league, eventId)
  const ref = refFor(match, bet)
  if (!ref) throw new HttpError(404, 'No such bet.')
  const key = betKey(ref)
  const existing = await findBet(key)
  if (existing > 0n) return { id: existing, hash: '' }
  if (buyer && (await tusdBalance(buyer.who)) < buyer.amount) throw new HttpError(409, "You don't have enough tUSD for this bet.", 'low_balance')
  // Bets on players close at kick-off; bets on the match stay open to the end.
  if (match.state === 'post' || (bet.kind === 'player' && inPlay(match))) throw new HttpError(409, 'This match has started, so this bet is closed.', 'started')
  let words: string
  if (bet.kind === 'player') words = (await fetchPlayerOffer(match, bet)).question
  else {
    // The market's own question must agree with the bet before we stand behind it.
    if (!(await fetchOffers(match)).some((o) => o.pick === pick)) throw noPrice()
    await priceOf(ref, match)
    words = question(bet, match)
  }
  const refund_after = BigInt(match.kickoff + REFUND_AFTER)
  try {
    const sent = await sendTx(() => operator().open({ question: words, key, hold: BigInt(holdFor(bet)), refund_after }))
    return { id: sent.result, hash: sent.hash }
  } catch (e) {
    // Two people can want the same new bet at once; the second one uses the first's.
    if (contractError(e) !== ALREADY_OPEN) throw e
    return { id: await findBet(key), hash: '' }
  }
}

// Each of these takes many bets or people, because an account can only have one
// transaction waiting at a time.
export const pause = (ids: bigint[]) => sendTx(() => operator().pause({ ids }))
export const resume = (ids: bigint[]) => sendTx(() => operator().resume({ ids }))
export const call = (results: { id: bigint; outcome: Outcome['tag'] }[]) =>
  sendTx(() => operator().call({ results: results.map(({ id, outcome }) => [id, { tag: outcome, values: undefined } as Outcome] as const) }))
/** Pays people on final bets. Someone already paid is skipped by the contract. */
export const pay = (list: Held[]) => sendTx(() => operator().pay({ list: list.map(({ id, who }) => [id, who] as const) }))
/** Turns a bet nobody could settle into refunds, once its time has passed. */
export const refundLate = (id: bigint) => sendTx(() => operator().refund_late({ id }))
