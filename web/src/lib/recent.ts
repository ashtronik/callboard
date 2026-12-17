// Shared, cached reads used by several pages, so Home, Portfolio and
// Leaderboard show the same numbers from the same source: trade events on
// chain (the RPC keeps about 7 days) and positions from the contract.
import { useEffect, useMemo, useState } from 'react'
import { callboard, fetchTrades, outcomeOf, priceYesBps, type Market, type TradeEvent } from './chain'

let cache: { at: number; since: number; p: Promise<TradeEvent[]> } | null = null
const TTL = 30_000
const CHANGED = 'callboard:trades-changed'
// Markets this browser just traded on: their positions are read even before
// the trade event shows up in the RPC (it can lag a few seconds).
const touched = new Set<string>()

/** Call after a successful trade: drops the cached trades and tells every page to reload now and again shortly. */
export function tradesChanged(id?: bigint) {
  if (id !== undefined) touched.add(String(id))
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

export interface PositionRow { m: Market; yes: bigint; no: bigint; paid: bigint; received: bigint }

/** What a position is worth now: payout if resolved, otherwise shares × current price. */
export function valueOf(r: PositionRow): bigint {
  const o = outcomeOf(r.m)
  if (o === 'Yes') return r.yes
  if (o === 'No') return r.no
  if (o === 'Invalid') return (r.yes + r.no) / 2n
  const p = BigInt(priceYesBps(r.m))
  return (r.yes * p + r.no * (10000n - p)) / 10000n
}

/**
 * The wallet's open positions: markets it traded (from trade events) or
 * created, with shares read from the contract and money in/out from trades.
 */
export function usePositions(address: string | null, markets: Market[] | null, all: TradeEvent[] | null) {
  const [rows, setRows] = useState<PositionRow[] | null>(null)
  useEffect(() => {
    if (!address || !markets || !all) return
    let alive = true
    const flows = new Map<string, { paid: bigint; received: bigint }>()
    for (const t of all) {
      if (t.trader !== address) continue
      const f = flows.get(String(t.id)) ?? { paid: 0n, received: 0n }
      if (t.buy) f.paid += t.amount; else f.received += t.amount
      flows.set(String(t.id), f)
    }
    const ids = new Set([...flows.keys(), ...touched])
    for (const m of markets) if (m.creator === address) ids.add(String(m.id))
    const cb = callboard()
    Promise.all(markets.filter((m) => ids.has(String(m.id))).map(async (m) => {
      const p = (await cb.position({ id: m.id, user: address })).result
      const f = flows.get(String(m.id)) ?? { paid: 0n, received: 0n }
      return { m, yes: p.yes, no: p.no, ...f }
    })).then((r) => { if (alive) setRows(r.filter((x) => x.yes > 0n || x.no > 0n)) })
      .catch(() => { if (alive) setRows([]) })
    return () => { alive = false }
  }, [address, markets, all])
  return address ? rows : null
}
