// Buying and selling live bets from the page. A Google account's bet is signed
// by our server; any other wallet gets a signed price and submits it itself.
// When an answer gets lost on the way, Stellar is asked what really happened:
// nobody is told "not placed" about a bet that was, or the other way round.
import { Buffer } from 'buffer'
import { Contract, nativeToScVal, xdr } from '@stellar/stellar-sdk'
import { Client as LiveClient, type Quote } from '../contracts/live'
import { ApiError, api, needOnline } from './account'
import type { LocalSigner, Signer } from './actions'
import { server } from './chain'
import { config } from './config'
import { LIVE_ERRORS, SETTLED_AFTER, SIGN_WITHIN, worstPrice } from './liveRules'

export interface Order {
  /** Which bet: the match and its pick; selling also needs its number. */
  match: string
  pick: string
  bet?: bigint
  buy: boolean
  yes: boolean
  /** Buying: tUSD to spend. Selling: shares to sell. 7 decimals. */
  qty: bigint
  /** The price on the button that was pressed. */
  seen: bigint
  /** How far the server's clock is ahead of this device's; it comes with the price. */
  ahead: number
}

/** `price` and `received` are null when all we know is that it went through. */
export interface Placed { price: bigint | null; received: bigint | null; hash: string }

/** After this long the browser stops waiting for our server. */
const ANSWER = 75_000
/** How long to keep asking a silent Stellar after that. */
const SILENT = 30_000
const EVERY = 2_000

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const limit = <T,>(work: Promise<T>, ms: number) => Promise.race([work, wait(ms).then(() => { throw new Error('No answer.') })])

/** The number a press has on Stellar; the server makes the same one (`nonceFor`). */
export async function nonceOf(who: string, request: string): Promise<bigint> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${who}:${request}`))
  return new DataView(hash).getBigUint64(0)
}

/** True when the contract has taken a price with this number. */
async function isUsed(nonce: bigint): Promise<boolean> {
  const { entries } = await server.getLedgerEntries(xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Contract(config.liveId).address().toScAddress(),
    key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Used'), nativeToScVal(nonce, { type: 'u64' })]),
    durability: xdr.ContractDataDurability.temporary,
  })))
  return entries.length > 0
}

/** Finds out if a press went through. `until` is when it can no longer happen. */
async function whatHappened(nonce: bigint, until: number, buy: boolean): Promise<Placed> {
  for (;;) {
    const late = Date.now() > until
    const used = await limit(isUsed(nonce), 8_000).catch(() => null)
    if (used) return { price: null, received: null, hash: '' }
    if (late && used === false) throw new ApiError(`Your ${buy ? 'bet' : 'sale'} didn't go through, and nothing changed. Try again.`, 503, 'not_placed')
    if (Date.now() > until + SILENT) throw new ApiError("We can't reach Stellar to check. Look at your portfolio before you try again.", 504, 'unconfirmed')
    await wait(EVERY)
  }
}

const refusal = (e: unknown): ApiError | null => {
  const code = /Error\(Contract, #(\d+)\)/.exec(String((e as Error)?.message ?? e))?.[1]
  const known = code && LIVE_ERRORS[Number(code)]
  return known ? new ApiError(known[1], known[0], known[2]) : null
}

const isPlaced = (e: unknown) => (e as ApiError | null)?.code === 'already_placed'
/** Our own refusals are certain. A lost answer or a crash is not. */
const isCertain = (e: unknown) => e instanceof ApiError && e.code !== 'unconfirmed' && (e.status < 500 || !!e.code)

/** Everything the server needs; bigints travel as text, and the deadline in the server's own time. */
const bodyOf = (o: Order, request: string) => ({
  action: o.buy ? 'buy' : 'sell', yes: o.yes, qty: String(o.qty), seen: String(o.seen), request,
  before: Math.round(Date.now() + o.ahead) + SIGN_WITHIN,
  ...(o.buy ? { match: o.match, pick: o.pick } : { bet: String(o.bet) }),
})

async function fromAccount(who: string, o: Order): Promise<Placed> {
  const request = crypto.randomUUID(), pressed = Date.now()
  try {
    const r = await api<{ price: string; received: string; hash: string }>('/api/live', bodyOf(o, request), ANSWER)
    return { price: BigInt(r.price), received: BigInt(r.received), hash: r.hash }
  } catch (e) {
    if (isCertain(e) && !isPlaced(e)) throw e
    return whatHappened(await nonceOf(who, request), pressed + SETTLED_AFTER, o.buy)
  }
}

type Sent = Record<Exclude<keyof Quote, 'buy' | 'yes'>, string> & Pick<Quote, 'buy' | 'yes'>

const wrongQuote = () => new ApiError('The price that came back is for a different bet, so nothing was signed.', 502, 'wrong_quote')

/** Reads a signed price, and refuses it unless it is for exactly this order. */
export function readQuote(q: Sent | undefined, who: string, o: Order): Quote {
  if (!q) throw wrongQuote()
  const quote: Quote = {
    contract: q.contract, who: q.who, buy: q.buy, yes: q.yes, id: BigInt(q.id), nonce: BigInt(q.nonce), price: BigInt(q.price),
    qty: BigInt(q.qty), round: Number(q.round), until: BigInt(q.until),
  }
  const worst = worstPrice(o.buy, o.seen, false)
  const same = quote.contract === config.liveId && quote.who === who && quote.buy === o.buy && quote.yes === o.yes && quote.qty === o.qty
    && (o.buy || quote.id === o.bet) && (o.buy ? quote.price <= worst : quote.price >= worst)
  if (!same) throw wrongQuote()
  return quote
}

async function fromWallet(wallet: LocalSigner, o: Order): Promise<Placed> {
  const who = wallet.publicKey
  const answer = await api<{ quote?: Sent; sig: string }>('/api/live', { ...bodyOf(o, crypto.randomUUID()), who }, ANSWER).catch((e) => {
    // This step only asks for a price: whatever went wrong, nothing was spent.
    throw isCertain(e) ? e : new ApiError('We got no price back, so nothing was spent. Try again.', 503, 'no_answer')
  })
  const quote = readQuote(answer.quote, who, o), sig = Buffer.from(answer.sig, 'hex')
  let signed = false
  const client = new LiveClient({
    contractId: config.liveId, server, rpcUrl: config.rpcUrl, networkPassphrase: config.networkPassphrase, publicKey: who,
    signTransaction: async (...a) => {
      const done = await wallet.signTransaction(...a)
      signed = true
      return done
    },
  })
  try {
    const life = { timeoutInSeconds: Math.max(5, Number(quote.until) - Math.floor(Date.now() / 1000)) }
    const tx = await (o.buy ? client.buy({ quote, sig }, life) : client.sell({ quote, sig }, life))
    const sent = await tx.signAndSend()
    return { price: quote.price, received: sent.result, hash: sent.sendTransactionResponse?.hash ?? '' }
  } catch (e) {
    const known = refusal(e)
    if (known && !isPlaced(known)) throw known
    // Without a signature nothing was ever sent.
    if (!signed) throw notSigned(e)
    return whatHappened(quote.nonce, Number(quote.until) * 1000 + 10_000, o.buy)
  }
}

function notSigned(e: unknown): ApiError {
  if (e instanceof ApiError) return e
  const why = String((e as Error)?.message ?? e)
  if (/account not found/i.test(why)) return new ApiError('This wallet has no test XLM yet. Fund it on testnet first, then try again.', 409, 'no_account')
  if (/reject|declin|cancel|denied|closed/i.test(why)) return new ApiError('You cancelled it in your wallet. Nothing was spent.', 409, 'cancelled')
  return new ApiError("Your wallet didn't sign this, so nothing was spent. Try again.", 409, 'not_signed')
}

let placing = false

/** Places one order. A second press while the first is on its way is refused. */
export async function placeBet(signer: Signer, order: Order): Promise<Placed> {
  if (placing) throw new ApiError('Your last bet is still going through.', 409, 'busy')
  needOnline()
  if (!order.buy && order.bet === undefined) throw new ApiError('Your shares are still loading, so nothing was sold. Try again in a few seconds.', 409, 'no_bet')
  placing = true
  try {
    return await (signer.kind === 'app' ? fromAccount(signer.address, order) : fromWallet(signer.local, order))
  } finally {
    placing = false
  }
}
