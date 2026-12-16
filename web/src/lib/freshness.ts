// Keeps one source of truth for market state across pages.
import type { Market } from './chain'

const STATUS_RANK: Record<string, number> = { Open: 0, Proposed: 1, Disputed: 2 }

/**
 * How far a market has progressed. Every part only grows on chain (trade count,
 * status, resolution), so the copy with the higher rank is the newer one.
 */
export function progress(m: Market): number {
  const resolved = m.resolution.tag !== 'Pending' ? 1 : 0
  const status = STATUS_RANK[m.status.tag] ?? 3
  return resolved * 1e12 + status * 1e10 + Number(m.trades)
}

/** The edge-cached list can lag a direct chain read by up to a minute; keep the newer copy. */
export function mergeFresh(list: Market[], fresh: Map<string, Market>): Market[] {
  if (fresh.size === 0) return list
  return list.map((m) => {
    const f = fresh.get(String(m.id))
    if (!f) return m
    if (progress(f) > progress(m)) return { ...f, rules: m.rules || f.rules, source: m.source || f.source }
    fresh.delete(String(m.id)) // the list caught up
    return m
  })
}
