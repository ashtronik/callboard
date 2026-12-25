// The operator's side of live bets: open them, pause them, call the result
// and pay everyone. Runs with the operator key, never from a person's request.
import { Keypair } from '@stellar/stellar-sdk'
import type { Outcome } from '../src/contracts/live.js'
import { liveAs, liveReader } from './chain.js'
import { env } from './env.js'
import { betKey, type BetRef } from './live.js'
import { fetchMatch } from './match.js'
import { fetchPrice } from './price.js'
import { sendTx } from './send.js'

const HOUR = 3600
/** Unplayed matches refund everyone after this long. */
const REFUND_AFTER = 48 * HOUR
/** Longest group one transaction pays; the contract allows no more. */
const PAY_GROUP = 10

const operator = () => liveAs(Keypair.fromSecret(env.liveOperatorSecret))

/**
 * Opens "TEAM to beat OTHER" for a match that has not started, only if it has
 * a real price right now. Returns the bet's id, also if it was already open.
 */
export async function openWinner(ref: BetRef, hold = 600): Promise<{ id: bigint; hash: string }> {
  const key = betKey(ref)
  const existing = (await liveReader().find({ key })).result
  if (existing > 0n) return { id: existing, hash: '' }
  const match = await fetchMatch(ref.league, ref.eventId)
  if (match.state !== 'pre') throw new Error(`${key}: the match has already started`)
  const [team, other] = ref.team === 'home' ? [match.homeShort, match.awayShort] : [match.awayShort, match.homeShort]
  await fetchPrice(ref.slug, match[ref.team])
  const question = `${team} to beat ${other}`
  const refund_after = BigInt(match.kickoff + REFUND_AFTER)
  const sent = await sendTx(() => operator().open({ question, key, hold: BigInt(hold), refund_after }))
  return { id: sent.result, hash: sent.hash }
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
