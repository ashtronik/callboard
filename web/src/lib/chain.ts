// Everything the app reads from or writes to Stellar goes through here.
import { Buffer } from 'buffer'
import { Account, Contract, contract, TransactionBuilder, rpc, scValToNative, nativeToScVal, xdr } from '@stellar/stellar-sdk'
import deployment from '../../../deployments/testnet.json'
import { Client as CallboardClient, type Market, type Kind, type Outcome } from '../contracts/callboard'
import { Client as TusdClient } from '../contracts/tusd'
import { ApiError } from './account'
import { config } from './config'
import { PatientServer } from './patient'
import type { Wallet } from './wallet'

export type { Market, Kind, Outcome }

export const server = new PatientServer(config.rpcUrl)

/**
 * Without a wallet these clients only read. They name no account then, which
 * saves a look-up before every read that now and then fails.
 */
function opts(wallet?: Wallet | null) {
  return {
    server,
    networkPassphrase: config.networkPassphrase,
    rpcUrl: config.rpcUrl,
    publicKey: wallet?.publicKey,
    signTransaction: wallet?.signTransaction,
    signAuthEntry: wallet?.signAuthEntry,
  }
}

export const callboard = (w?: Wallet | null) => new CallboardClient({ ...opts(w), contractId: config.callboardId })
export const tusdToken = (w?: Wallet | null) => new TusdClient({ ...opts(w), contractId: config.tusdId })

// Market fields that are bigints on chain; the JSON API sends them as strings.
const BIG_FIELDS = new Set(['id', 'created_at', 'close_time', 'pool_yes', 'pool_no', 'collateral', 'volume', 'creator_fees', 'bond_held', 'strike', 'at'])
const revive = (k: string, v: unknown) => (BIG_FIELDS.has(k) && typeof v === 'string' && /^-?\d+$/.test(v) ? BigInt(v) : v)

const CACHE_KEY = 'callboard.markets.v1'

/** Markets from the last visit, for an instant first paint (may be stale). */
export function cachedMarkets(): Market[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw, revive) as { markets: Market[]; contract: string }
    return data.contract === config.callboardId ? data.markets : null
  } catch {
    return null
  }
}

/**
 * All markets, newest first, without rules text. Comes from /api/markets
 * (cached at the edge); falls back to reading the contract directly.
 */
export async function fetchMarkets(): Promise<Market[]> {
  try {
    const res = await fetch('/api/markets')
    if (!res.ok) throw new Error(String(res.status))
    const text = await res.text()
    const { markets } = JSON.parse(text, revive) as { markets: Market[] }
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ contract: config.callboardId, markets: JSON.parse(text).markets }))
    } catch { /* storage full: skip the cache */ }
    return markets
  } catch {
    return fetchMarketsFromChain()
  }
}

async function fetchMarketsFromChain(): Promise<Market[]> {
  const cb = callboard()
  const count = Number((await cb.market_count()).result)
  const pages: Promise<Market[]>[] = []
  for (let start = 1; start <= count; start += 50) {
    pages.push(cb.markets({ start: BigInt(start), limit: 50 }).then((t) => t.result))
  }
  return (await Promise.all(pages)).flat().reverse()
}

export async function fetchMarket(id: bigint): Promise<Market> {
  const r = (await callboard().get_market({ id })).result as Market | { error: unknown }
  // A missing market comes back as an error value rather than a throw.
  if (!r || 'error' in r || typeof (r as Market).id !== 'bigint') throw new Error(`Market ${id} not found`)
  return r as Market
}

export function priceYesBps(m: Market): number {
  const y = Number(m.pool_yes)
  const n = Number(m.pool_no)
  return y + n === 0 ? 5000 : Math.round((n * 10000) / (y + n))
}

export function outcomeOf(m: Market): Outcome['tag'] | null {
  return m.resolution.tag === 'Final' ? m.resolution.values[0].tag : null
}

export async function balanceOf(addr: string): Promise<bigint> {
  return (await tusdToken().balance({ id: addr })).result
}

/** True when the account exists on the network (it has been funded with test XLM). */
export async function accountExists(addr: string): Promise<boolean> {
  try {
    await server.getAccount(addr)
    return true
  } catch {
    return false
  }
}

/** Seconds until this address can claim the tUSD faucet again (0 = now). */
export async function faucetWait(addr: string): Promise<number> {
  return Number((await tusdToken().faucet_wait({ who: addr })).result)
}

export const FRIENDBOT_HELP = 'https://lab.stellar.org/account/fund'

/** Stellar answers at most this many entries at a time. */
const MAX_ENTRIES = 200

/**
 * What somebody holds on each of these markets, straight from the contract's
 * storage. Trade events are only kept for about a week, so they can't tell.
 */
export async function readPositions(ids: bigint[], who: string): Promise<Map<bigint, { yes: bigint; no: bigint }>> {
  const contract = new Contract(config.callboardId).address().toScAddress()
  const keys = ids.map((id) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract,
    key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Pos'), nativeToScVal(id, { type: 'u64' }), nativeToScVal(who, { type: 'address' })]),
    durability: xdr.ContractDataDurability.persistent,
  })))
  const groups: xdr.LedgerKey[][] = []
  for (let i = 0; i < keys.length; i += MAX_ENTRIES) groups.push(keys.slice(i, i + MAX_ENTRIES))
  const found = new Map<bigint, { yes: bigint; no: bigint }>()
  for (const { entries } of await Promise.all(groups.map((g) => server.getLedgerEntries(...g)))) for (const { val } of entries) {
    if (val.type !== 'contractData') continue
    const [, id] = scValToNative(val.contractData.key) as [string, bigint, string]
    found.set(id, scValToNative(val.contractData.val) as { yes: bigint; no: bigint })
  }
  return found
}

// ---------- trade history from contract events ----------

export interface TradeEvent {
  id: bigint
  trader: string
  buy: boolean
  yes: boolean
  amount: bigint
  shares: bigint
  priceYesBps: number
  ledger: number
  time: number
  txHash: string
}

const TRADE = xdr.ScVal.scvSymbol('trade')
const CREATED = xdr.ScVal.scvSymbol('created')
const RESOLVED = xdr.ScVal.scvSymbol('resolved')

const CLEAR_OF_END = 20

export interface Settlement { price: number; checkPrice: number; via: string }

/**
 * Trade events since `sinceSec` (unix seconds), limited to the RPC retention
 * window (about 7 days on testnet). RPC scans a bounded ledger range per
 * call, so we keep following the cursor until we reach the latest ledger.
 */
export async function fetchTrades(marketId?: bigint, sinceSec?: number): Promise<TradeEvent[]> {
  return (await fetchHistory(marketId, sinceSec)).trades
}

/** Trades plus, for a single market, its opening YES price from the `created` event. */
export async function fetchHistory(marketId?: bigint, sinceSec?: number): Promise<{ trades: TradeEvent[]; openingBps: number | null; settlement: Settlement | null }> {
  let openingBps: number | null = null
  let settlement: Settlement | null = null
  const latest = await server.getLatestLedger()
  const topics = marketId === undefined
    ? [[TRADE.toXDR('base64'), '*', '*']]
    : [
        [TRADE.toXDR('base64'), nativeToScVal(marketId, { type: 'u64' }).toXDR('base64'), '*'],
        [CREATED.toXDR('base64'), nativeToScVal(marketId, { type: 'u64' }).toXDR('base64'), '*'],
        [RESOLVED.toXDR('base64'), nativeToScVal(marketId, { type: 'u64' }).toXDR('base64')],
      ]
  const filters = [{ type: 'contract' as const, contractIds: [config.callboardId], topics }]
  const ageLedgers = sinceSec ? Math.ceil((Date.now() / 1000 - sinceSec) / 5) + 120 : 17280 * 7
  let startLedger = Math.max(latest.sequence - ageLedgers, 1)
  const out: TradeEvent[] = []
  let cursor: string | undefined
  for (let page = 0; page < 40; page++) {
    let res: rpc.Api.GetEventsResponse
    try {
      res = cursor
        ? await server.getEvents({ filters, cursor, limit: 1000 })
        : await server.getEvents({ filters, startLedger, limit: 1000 })
    } catch (e) {
      // Start ledger is older than what RPC keeps: retry from the oldest kept ledger.
      // Stellar's refusals are plain objects, so String(e) would only say "[object Object]".
      const m = /ledger range: (\d+)/.exec(String((e as { message?: unknown } | null)?.message ?? e))
      // Ledgers fall off the old end all the time, so stay a little clear of it.
      if (!cursor && m && startLedger < Number(m[1]) + CLEAR_OF_END) { startLedger = Number(m[1]) + CLEAR_OF_END; continue }
      throw e
    }
    for (const ev of res.events) {
      const v = scValToNative(ev.value) as Record<string, unknown>
      const kind = scValToNative(ev.topic[0])
      if (kind === 'created') { openingBps = Number(v.price_yes_bps); continue }
      if (kind === 'resolved') { settlement = { price: Number(v.price) / 1e14, checkPrice: Number(v.check_price) / 1e14, via: String(v.via) }; continue }
      out.push({
        id: scValToNative(ev.topic[1]) as bigint,
        trader: scValToNative(ev.topic[2]) as string,
        buy: v.buy as boolean,
        yes: v.yes as boolean,
        amount: v.amount as bigint,
        shares: v.shares as bigint,
        priceYesBps: Number(v.price_yes_bps),
        ledger: ev.ledger,
        time: Date.parse(ev.ledgerClosedAt),
        txHash: ev.txHash,
      })
    }
    // Cursor ids start with the ledger's TOID (ledger << 32).
    const cursorLedger = Number(BigInt(res.cursor.split('-')[0]) >> 32n)
    if (!res.cursor || cursorLedger >= res.latestLedger) break
    cursor = res.cursor
  }
  return { trades: out, openingBps, settlement }
}

/** Said when money may or may not have moved. */
export const UNSURE = "We can't tell if this went through. Check your portfolio before you try again."
/** How long to ask Stellar what became of a transaction whose answer got lost. */
const FOLLOW = 60_000

/** The outcome of a signed transaction, or null when it can never land any more. */
async function whatBecameOf(signed: NonNullable<contract.AssembledTransaction<unknown>['signed']>) {
  const hash = Buffer.from(signed.hash()).toString('hex'), expires = Number(signed.timeBounds?.maxTime ?? Infinity)
  for (const end = Date.now() + FOLLOW; Date.now() < end; await new Promise((r) => setTimeout(r, 2_000))) {
    const found = await server.getTransaction(hash).catch(() => null)
    if (found && found.status !== 'NOT_FOUND') return { hash, found }
    if (found && Number(found.latestLedgerCloseTime) > expires) return null
  }
  throw new ApiError(UNSURE, 504, 'unconfirmed')
}

/**
 * Sends from a wallet in this browser. It starts again when things changed on
 * the way (another market took the next number), but only when the last try
 * certainly did nothing: a second one while the first can still land would
 * spend the money twice.
 */
export async function sendWithRetry<T>(build: () => Promise<contract.AssembledTransaction<T>>, tries = 3): Promise<{ result: T; hash?: string }> {
  for (let i = 1; ; i++) {
    let tx: contract.AssembledTransaction<T> | undefined
    try {
      tx = await build()
      const sent = await tx.signAndSend()
      // Reading the result throws when the transaction ran and failed.
      return { result: sent.result, hash: sent.sendTransactionResponse?.hash }
    } catch (e) {
      const message = String((e as Error)?.message ?? e)
      // Contract errors are final.
      if (message.includes('Error(Contract')) throw e
      if (tx && !tx.signed) throw /reject|declin|cancel|denied|closed/i.test(message) ? new ApiError('You cancelled it in your wallet. Nothing was sent.', 409, 'cancelled') : e
      if (tx?.signed && !didNothing(e)) {
        const end = await whatBecameOf(tx.signed)
        if (end?.found.status === 'SUCCESS') return { result: tx.options.parseResultXdr(end.found.returnValue!), hash: end.hash }
      }
      if (i >= tries) throw tx || !isLost(e) ? e : new ApiError("We can't reach Stellar right now, so nothing was sent.", 503, 'unreachable')
      await new Promise((r) => setTimeout(r, 1_500))
    }
  }
}

/** Refused before it reached a block, or run by Stellar and failed: either way nothing changed. */
const didNothing = (e: unknown) => e instanceof contract.SentTransaction.Errors.SendFailed || /^Transaction failed!/.test(String((e as Error)?.message))
/** No answer came back at all. */
const isLost = (e: unknown) => e instanceof TypeError || (e as { code?: number } | null)?.code === -32004

// A simulation only needs something in the sender's place; it is never looked up.
const NOBODY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'

/** Latest Reflector price for a feed (USD), read by simulating `lastprice`. */
export async function oraclePrice(feed: string): Promise<{ price: number; time: number } | null> {
  const asset = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Other'), xdr.ScVal.scvSymbol(feed)])
  const tx = new TransactionBuilder(new Account(NOBODY, '0'), { fee: '100', networkPassphrase: config.networkPassphrase })
    .addOperation(new Contract(deployment.reflector).call('lastprice', asset)).setTimeout(30).build()
  const sim = await server.simulateTransaction(tx)
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) return null
  const v = scValToNative(sim.result.retval) as { price: bigint; timestamp: bigint } | undefined
  return v ? { price: Number(v.price) / 1e14, time: Number(v.timestamp) * 1000 } : null
}

export function txLink(hash: string) {
  return `${config.explorer}/tx/${hash}`
}

export function contractLink(id: string) {
  return `${config.explorer}/contract/${id}`
}

/** Turns a contract error into a sentence a person can act on. */
export function explainError(e: unknown): string {
  const s = String((e as Error)?.message ?? e)
  const known: Record<string, string> = {
    // #3 is also tUSD's InsufficientBalance; the UI checks the seed minimum before sending.
    '#3': 'Not enough tUSD. Use the faucet to get more.',
    '#4': 'This market is closed for trading.',
    '#5': 'This market has not closed yet.',
    '#6': 'This action is not available at the market’s current stage.',
    '#8': 'The price moved before your trade went through. Try again.',
    '#9': 'You don’t hold that many shares.',
    '#10': 'The oracle has no fresh price for the close time yet. Try again in a few minutes.',
    '#11': 'The two price oracles disagree by more than 1%, so the market refuses to settle.',
    '#12': 'The dispute window is still open.',
    '#13': 'The dispute window has closed.',
    '#15': 'Nothing to claim yet.',
    '#16': 'Price markets support BTC, ETH, XLM and USDC.',
  }
  for (const [code, msg] of Object.entries(known)) {
    if (s.includes(`Error(Contract, ${code})`)) return msg
  }
  // Our server's own refusals are already in plain words. Without a code, a crash or a lost answer can still have moved money.
  if (e instanceof ApiError && (e.status < 500 || e.code)) return e.message
  if (e instanceof ApiError || isLost(e)) return UNSURE
  return 'The transaction failed. Check your balance and try again.'
}
