// The operator's side of live bets: open them, pause them, call the result
// and pay everyone. Runs with the operator key. A person's request can only
// open a bet we offer; it can never pause, call or pay one.
import { Keypair } from '@stellar/stellar-sdk'
import type { Outcome } from '../src/contracts/live.js'
import { holdFor, question, readPick, yesOutcome } from './bets.js'
import { contractError, liveAs, liveReader, tusdBalance } from './chain.js'
import { env } from './env.js'
import { HttpError } from './http.js'
import { betKey, refFor } from './live.js'
import { fetchMatch, type League } from './match.js'
import { fetchOffers } from './offers.js'
import { fetchPrice, noPrice } from './price.js'
import { sendTx } from './send.js'

const HOUR = 3600
/** Unplayed matches refund everyone after this long. */
const REFUND_AFTER = 48 * HOUR
/** The contract's AlreadyExists. */
const ALREADY_OPEN = 113
/** Longest group one transaction pays; the contract allows no more. */
const PAY_GROUP = 10

const operator = () => liveAs(Keypair.fromSecret(env.liveOperatorSecret))

/** Id of an opened bet, or 0. */
export const findBet = async (key: string): Promise<bigint> => (await liveReader().find({ key })).result

/** The person a new bet is opened for. They must be able to pay for it. */
export interface Buyer { who: string; amount: bigint }

/**
 * Opens a bet for a match that has not started, only if it has a real price
 * right now. Returns the bet's id, also if it was already open. Bets are opened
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
  if (match.state !== 'pre') throw new HttpError(409, 'This match has started, so this bet is closed.', 'started')
  // The market's own question must agree with the bet before we stand behind it.
  if (!(await fetchOffers(match)).some((o) => o.pick === pick)) throw noPrice()
  await fetchPrice(ref.slug, yesOutcome(bet, match))
  const refund_after = BigInt(match.kickoff + REFUND_AFTER)
  try {
    const sent = await sendTx(() => operator().open({ question: question(bet, match), key, hold: BigInt(holdFor(bet)), refund_after }))
    return { id: sent.result, hash: sent.hash }
  } catch (e) {
    // Two people can want the same new bet at once; the second one uses the first's.
    if (contractError(e) !== ALREADY_OPEN) throw e
    return { id: await findBet(key), hash: '' }
  }
}

export const pause = (id: bigint) => sendTx(() => operator().pause({ id }))
export const resume = (id: bigint) => sendTx(() => operator().resume({ id }))
export const call = (id: bigint, outcome: Outcome['tag']) =>
  sendTx(() => operator().call({ id, outcome: { tag: outcome, values: undefined } as Outcome }))

/** Pays every holder of a final bet. Safe to run again if it stops half-way. */
export async function payEveryone(id: bigint): Promise<string[]> {
  const { holders } = (await liveReader().bet({ id })).result
  const hashes: string[] = []
  for (let next = 0; next < holders; ) {
    const sent = await sendTx(() => operator().pay_all({ id, start: next, limit: PAY_GROUP }))
    hashes.push(sent.hash)
    next = sent.result
  }
  return hashes
}
