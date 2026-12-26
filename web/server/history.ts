// What people did lately, read from the events both contracts publish: live
// bets (contracts/live) and markets made by people (contracts/callboard).
// Stellar's public server keeps about seven days of events. What a person won
// or lost over a longer time is in the contract itself: see record.ts.
import { nativeToScVal, scValToNative, StrKey, type rpc, type xdr } from '@stellar/stellar-sdk'
import { chain } from './env.js'
import { HttpError } from './http.js'
import { readBets } from './list.js'
import { inGroups, remember } from './remember.js'
import { server } from './send.js'

/** A bet on a match, or a market somebody made. They are numbered separately. */
export type Of = 'bet' | 'market'

interface Base { of: Of; id: bigint; ledger: number; time: number; hash: string; who: string }
export interface Trade extends Base {
  kind: 'trade'
  buy: boolean
  yes: boolean
  /** tUSD paid in, or received after the fee. */
  amount: bigint
  shares: bigint
}
/** Money paid out on a finished bet, or taken out of a finished market. */
export interface Payment extends Base { kind: 'paid'; amount: bigint }
export type Entry = Trade | Payment

const TRADE: Record<Of, string> = { bet: 'live_trade', market: 'trade' }
const PAID: Record<Of, string> = { bet: 'paid', market: 'redeemed' }
const contracts: Record<Of, string> = { bet: chain.live, market: chain.callboard }
/** Every event starts with its name; "**" is whatever follows. */
const topic = (name: string) => [nativeToScVal(name, { type: 'symbol' }).toXDR('base64'), '**']
const filters: rpc.Api.EventFilter[] = (['bet', 'market'] as const).map((of) => ({
  type: 'contract', contractIds: [contracts[of]], topics: [topic(TRADE[of]), topic(PAID[of])],
}))

type RawEvent = Pick<rpc.Api.EventResponse, 'topic' | 'value' | 'ledger' | 'ledgerClosedAt' | 'txHash'>

/** One event as something a person did, or null for anything else. */
export function readEvent(of: Of, e: RawEvent): Entry | null {
  const [name, id, who] = e.topic.map((t: xdr.ScVal) => scValToNative(t)) as [string, bigint, string]
  const v = scValToNative(e.value) as { buy: boolean; yes: boolean; amount: bigint; shares: bigint; payout: bigint }
  const base = { of, id, who, ledger: e.ledger, time: Date.parse(e.ledgerClosedAt), hash: e.txHash }
  if (name === TRADE[of]) return { ...base, kind: 'trade', buy: v.buy, yes: v.yes, amount: v.amount, shares: v.shares }
  if (name === PAID[of]) return { ...base, kind: 'paid', amount: of === 'bet' ? v.amount : v.payout }
  return null
}

/** Stellar looks through this many ledgers per question at most. */
const SPAN = 10_000
const AT_ONCE = 6
const PAGE = 1_000
/** Ledgers fall off the old end all the time, so stay a little clear of it. */
const CLEAR_OF_END = 120
/** Stellar's servers can be a few ledgers apart, so look a little further back. */
const OVERLAP = 12
const WEEK = 7 * 24 * 3600 * 1000

/** Everything from ledger `from` up to and including `to`, or to the newest one. */
async function readFrom(from: number, to?: number): Promise<{ entries: Entry[]; to: number }> {
  const entries: Entry[] = []
  let page = await server.getEvents({ filters, startLedger: from, ...(to && { endLedger: to + 1 }), limit: PAGE })
  for (;;) {
    const end = to ?? page.latestLedger
    for (const e of page.events) {
      if (e.ledger > end) continue
      const entry = readEvent(e.contractId?.contractId() === contracts.bet ? 'bet' : 'market', e)
      if (entry) entries.push(entry)
    }
    // A cursor starts with the ledger it has reached (ledger << 32).
    const reached = page.cursor ? Number(BigInt(page.cursor.split('-')[0]) >> 32n) : end
    if (reached >= end) return { entries, to: end }
    page = await server.getEvents({ filters, cursor: page.cursor, limit: PAGE })
  }
}

async function readAll(): Promise<{ entries: Entry[]; to: number }> {
  const { oldestLedger, latestLedger } = await server.getHealth()
  const starts: number[] = []
  for (let l = oldestLedger + CLEAR_OF_END; l <= latestLedger; l += SPAN) starts.push(l)
  const parts = await inGroups(starts, AT_ONCE, (l) => readFrom(l, Math.min(l + SPAN - 1, latestLedger)))
  return { entries: parts.flatMap((p) => p.entries), to: latestLedger }
}

let kept: { entries: Entry[]; to: number } | null = null

/** The last week, oldest first. After the first time only new ledgers are read. */
export const readHistory = () => remember('history', 5_000, async (): Promise<Entry[]> => {
  const before = kept
  if (!before) kept = await readAll()
  else {
    // A closed ledger never changes, so what was read once stays true.
    const more = await readFrom(before.to - OVERLAP)
    kept = { entries: [...before.entries, ...more.entries.filter((e) => e.ledger > before.to)], to: Math.max(before.to, more.to) }
  }
  const since = Date.now() - WEEK
  kept.entries = kept.entries.filter((e) => e.time >= since)
  return kept.entries
})

export type Told = Entry & { question?: string }

/** The newest things people did, or one person did, newest first. */
export async function latest(count: number, who?: string): Promise<Told[]> {
  if (who !== undefined && !StrKey.isValidEd25519PublicKey(who)) throw new HttpError(400, 'That is not a Stellar address.')
  const [all, bets] = await Promise.all([readHistory(), readBets()])
  const names = new Map(bets.map((b) => [b.id, b.question]))
  return all.filter((e) => who === undefined || e.who === who).slice(-count).reverse()
    .map((e) => (e.of === 'bet' ? { ...e, question: names.get(e.id) } : e))
}

/** The same for the bets of one match ("EPL:401878737"). */
export async function latestOn(match: string, count: number): Promise<Told[]> {
  const [all, bets] = await Promise.all([readHistory(), readBets()])
  const names = new Map(bets.filter((b) => b.key.startsWith(`${match}:`)).map((b) => [b.id, b.question]))
  return all.filter((e) => e.of === 'bet' && names.has(e.id)).slice(-count).reverse().map((e) => ({ ...e, question: names.get(e.id) }))
}

/** For tests. */
export const forgetHistory = () => { kept = null }
