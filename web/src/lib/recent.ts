// Shared, cached reads used by several pages, so Home, Portfolio and
// Leaderboard show the same numbers from the same source: trade events on
// chain (the RPC keeps about 7 days) and positions from the contract.
import { useEffect, useMemo, useState } from 'react'
import { fetchTrades, outcomeOf, priceYesBps, readPositions, type Market, type TradeEvent } from './chain'

let cache: { at: number; since: number; p: Promise<TradeEvent[]> } | null = null
const TTL = 30_000
const CHANGED = 'callboard:trades-changed'

/** Call after a successful trade: drops the cached trades and tells every page to reload now and again shortly. */
export function tradesChanged() {
  const bump = () => { cache = null; window.dispatchEvent(new Event(CHANGED)) }
  bump()
  setTimeout(bump, 6_000)
  setTimeout(bump, 15_000)
}

function trades(since: number) {
  if (!cache || cache.since !== since || Date.now() - cache.at > TTL) {
    const p = fetchTrades(undefined, since)
    cache = { at: Date.now(), since, p }
    p.catch(() => { cache = null })
  }
  return cache.p
}

/** All trades the network still has, oldest first; null while loading. */
export function useRecentTrades(markets: Market[] | null): TradeEvent[] | null {
  const since = useMemo(() => (markets?.length ? Math.min(...markets.map((m) => Number(m.created_at))) : undefined), [markets])
  const [data, setData] = useState<TradeEvent[] | null>(null)
  useEffect(() => {
    if (since === undefined) return
    let alive = true
    const load = () => trades(since).then((t) => { if (alive) setData(t) }).catch(() => { if (alive) setData([]) })
    load()
    const t = setInterval(() => { if (!document.hidden) load() }, TTL)
    window.addEventListener(CHANGED, load)
    return () => { alive = false; clearInterval(t); window.removeEventListener(CHANGED, load) }
  }, [since])
  return data
}

export interface PositionRow {
  m: Market; yes: bigint; no: bigint
  /** What the shares still held cost. Null when part of the buying is older than the trades Stellar keeps. */
  cost: bigint | null
  /** Money in and out during the last week. */
  paid: bigint; received: bigint
}

/** What a position is worth now: payout if resolved, otherwise shares × current price. */
export function valueOf(r: PositionRow): bigint {
  const o = outcomeOf(r.m)
  if (o === 'Yes') return r.yes
  if (o === 'No') return r.no
  if (o === 'Invalid') return (r.yes + r.no) / 2n
  const p = BigInt(priceYesBps(r.m))
  return (r.yes * p + r.no * (10000n - p)) / 10000n
}

/** Shares and their cost after these trades, oldest first. Selling takes its share of the cost with it. */
export function costAfter(trades: Pick<TradeEvent, 'buy' | 'yes' | 'amount' | 'shares'>[]): { yes: bigint; no: bigint; cost: bigint } {
  const side = { yes: { n: 0n, cost: 0n }, no: { n: 0n, cost: 0n } }
  for (const t of trades) {
    const s = t.yes ? side.yes : side.no
    if (t.buy) { s.n += t.shares; s.cost += t.amount; continue }
    s.cost -= s.n > 0n ? (s.cost * t.shares) / s.n : 0n
    s.n -= t.shares
  }
  return { yes: side.yes.n, no: side.no.n, cost: side.yes.cost + side.no.cost }
}

/** One market somebody has shares in. `mine`: their trades on it that are still kept. */
export function positionOf(m: Market, has: { yes: bigint; no: bigint }, mine: TradeEvent[]): PositionRow {
  const sum = (buy: boolean) => mine.filter((t) => t.buy === buy).reduce((n, t) => n + t.amount, 0n)
  const known = costAfter(mine)
  return { m, yes: has.yes, no: has.no, cost: known.yes === has.yes && known.no === has.no ? known.cost : null, paid: sum(true), received: sum(false) }
}

/** Every market this wallet has shares in. `rows` is null until read; `down` when it could not be. */
export function usePositions(address: string | null, markets: Market[] | null, all: TradeEvent[] | null): { rows: PositionRow[] | null; down: boolean } {
  const [got, setGot] = useState<{ who: string; rows: PositionRow[] | null; down: boolean } | null>(null)
  useEffect(() => {
    if (!address || !markets || !all) return
    let alive = true
    // A market nobody traded has no shares out, except those its maker took from the pool.
    const maybe = markets.filter((m) => m.trades > 0 || m.creator === address)
    const mine = all.filter((t) => t.trader === address)
    // The market list can be a little behind somebody's own trade.
    for (const t of mine) if (!maybe.some((m) => m.id === t.id)) maybe.push(...markets.filter((m) => m.id === t.id))
    readPositions(maybe.map((m) => m.id), address).then((has) => {
      if (!alive) return
      const rows = maybe.flatMap((m) => { const h = has.get(m.id); return h && (h.yes > 0n || h.no > 0n) ? [positionOf(m, h, mine.filter((t) => t.id === m.id))] : [] })
      setGot({ who: address, rows, down: false })
    }, () => { if (alive) setGot((old) => ({ who: address, rows: old?.who === address ? old.rows : null, down: true })) })
    return () => { alive = false }
  }, [address, markets, all])
  // Nothing of the last account stays on screen after another one signs in.
  return got && got.who === address ? got : { rows: null, down: false }
}
