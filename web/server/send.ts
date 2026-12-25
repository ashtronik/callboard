// Sends a transaction and finds out for certain what became of it.
import { Keypair, rpc, xdr } from '@stellar/stellar-sdk'
import type { AssembledTransaction } from '@stellar/stellar-sdk/contract'
import { chain } from './env.js'
import { HttpError } from './http.js'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** What Stellar's server answers when too many are asking at once. */
const QUEUE_FULL = -32004
/** Pauses before asking again; it is busy for moments at a time. */
const PAUSES = [300, 700, 1_500, 3_000]

/** Asks again when Stellar is too busy to answer. A simulation changes nothing, so repeating it is safe. */
class PatientServer extends rpc.Server {
  override async simulateTransaction(...question: Parameters<rpc.Server['simulateTransaction']>) {
    for (const pause of PAUSES) {
      try {
        return await super.simulateTransaction(...question)
      } catch (e) {
        if ((e as { code?: number } | null)?.code !== QUEUE_FULL) throw e
        await wait(pause)
      }
    }
    return super.simulateTransaction(...question)
  }
}

export const server = new PatientServer(chain.rpcUrl)

type Signed = NonNullable<AssembledTransaction<unknown>['signed']>

/** The three questions asked of Stellar. Swapped out in tests. */
export const network = {
  send: (tx: Signed) => server.sendTransaction(tx),
  find: (hash: string) => server.getTransaction(hash),
  /** The last transaction number an account used, and the block that says so. */
  async lastUsed(address: string) {
    const account = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrPublicKey() }))
    const { entries, latestLedger } = await server.getLedgerEntries(account)
    const entry = entries[0]?.val
    return { sequence: entry?.type === 'account' ? BigInt(entry.value.seqNum.toString()) : 0n, ledger: latestLedger }
  },
}
type Network = typeof network

const POLL = 1_000
/** How long to keep waiting for a turn while the account is busy. */
const BUSY_LIMIT = 12_000
/** Tries before a failure is reported. */
const TRIES = 3

/** Sending the very same transaction again is harmless: Stellar runs it once. */
async function submit(tx: Signed, net: Network) {
  for (let i = 1; ; i++) {
    try {
      return (await net.send(tx)).status
    } catch (e) {
      // It may have arrived even though the answer did not, so follow it.
      if (i === TRIES) return 'PENDING'
      console.error('sending again', e)
      await wait(POLL)
    }
  }
}

/**
 * Waits for the outcome. "dropped" means it can never happen any more: either
 * its time ran out, or another transaction from the same account took its
 * number, as seen in a block at least as new as the one that proves it.
 */
async function follow(tx: Signed, hash: string, net: Network) {
  const expires = Number(tx.timeBounds?.maxTime ?? 0)
  const giveUp = expires * 1000 + 15_000
  let provenAt = Infinity
  while (Date.now() < giveUp) {
    await wait(POLL)
    try {
      const found = await net.find(hash)
      if (found.status !== 'NOT_FOUND') return found
      if (found.latestLedger >= provenAt || Number(found.latestLedgerCloseTime) > expires) return 'dropped'
      if (provenAt === Infinity) {
        const { sequence, ledger } = await net.lastUsed(tx.source)
        if (sequence >= BigInt(tx.sequence)) provenAt = ledger
      }
    } catch (e) {
      console.error('checking again', e)
    }
  }
  throw new HttpError(504, "Stellar hasn't confirmed this yet. Check your bets before trying again.", 'unconfirmed')
}

/**
 * Sign, send and wait for the result. Starts again only when the last try
 * certainly changed nothing, so nothing ever happens twice.
 */
export async function sendTx<T>(build: () => Promise<AssembledTransaction<T>>, net: Network = network) {
  const busyUntil = Date.now() + BUSY_LIMIT
  for (let failures = 0; ; ) {
    let problem: unknown
    try {
      const tx = await build()
      // Nothing would change, for example because someone else just did it.
      if (tx.isReadCall) return { result: tx.result, hash: '' }
      await tx.sign()
      const signed = tx.signed!
      const hash = Buffer.from(signed.hash()).toString('hex')
      const status = await submit(signed, net)
      if (status === 'TRY_AGAIN_LATER') {
        // One waiting transaction per account: ours goes in the next block.
        if (Date.now() > busyUntil) throw new HttpError(503, 'Stellar is busy right now. Try again in a moment.', 'busy')
        await wait(2 * POLL)
        continue
      }
      if (status === 'ERROR') {
        problem = new Error(`Stellar refused transaction ${hash}`)
      } else {
        const outcome = await follow(signed, hash, net)
        if (outcome !== 'dropped' && outcome.status === 'SUCCESS') {
          return { result: tx.options.parseResultXdr(outcome.returnValue!), hash }
        }
        problem = new Error(outcome === 'dropped' ? `Transaction ${hash} was replaced` : `Transaction ${hash} failed`)
      }
    } catch (e) {
      // A contract's refusal and our own plain messages are final.
      if (e instanceof HttpError || String((e as Error)?.message ?? e).includes('Error(Contract')) throw e
      problem = e
    }
    if (++failures === TRIES) throw problem
    await wait(POLL)
  }
}
