import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../state'
import { fetchTrades, type TradeEvent } from '../lib/chain'
import { shortAddr, tusd } from '../lib/format'

export function Leaderboard() {
  const { markets, wallet } = useApp()
  const [trades, setTrades] = useState<TradeEvent[] | null>(null)
  const since = useMemo(() => (markets?.length ? Math.min(...markets.map((m) => Number(m.created_at))) : undefined), [markets])
  useEffect(() => { if (since !== undefined) fetchTrades(undefined, since).then(setTrades).catch(() => setTrades([])) }, [since])

  const creators = useMemo(() => {
    const map = new Map<string, { fees: bigint; volume: bigint; count: number }>()
    for (const m of markets ?? []) {
      const c = map.get(m.creator) ?? { fees: 0n, volume: 0n, count: 0 }
      c.fees += m.creator_fees; c.volume += m.volume; c.count += 1
      map.set(m.creator, c)
    }
    return [...map.entries()].sort((a, b) => Number(b[1].fees - a[1].fees)).slice(0, 15)
  }, [markets])

  const traders = useMemo(() => {
    const map = new Map<string, { volume: bigint; count: number }>()
    for (const t of trades ?? []) {
      const c = map.get(t.trader) ?? { volume: 0n, count: 0 }
      c.volume += t.amount; c.count += 1
      map.set(t.trader, c)
    }
    return [...map.entries()].sort((a, b) => Number(b[1].volume - a[1].volume)).slice(0, 15)
  }, [trades])

  const you = (a: string) => (a === wallet?.publicKey ? ' (you)' : '')
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <h1 className="display text-4xl">Leaderboard</h1>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl bg-board text-paper">
          <h2 className="border-b border-board-edge px-4 py-3 font-semibold text-amber">Top market creators by earnings</h2>
          <ol className="divide-y divide-board-edge/60">
            {creators.map(([a, c], i) => (
              <li key={a} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span><span className="num mr-3 text-paper/50">{i + 1}</span>{shortAddr(a)}{you(a)} <span className="text-paper/50">{c.count} markets</span></span>
                <span className="num font-semibold text-amber">{tusd(c.fees)} tUSD</span>
              </li>
            ))}
            {creators.length === 0 && <li className="px-4 py-3 text-sm text-paper/60">No creators yet.</li>}
          </ol>
        </section>
        <section className="rounded-xl bg-paper ring-1 ring-line">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Most active traders (last 7 days)</h2>
          <ol className="divide-y divide-line">
            {traders.map(([a, c], i) => (
              <li key={a} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span><span className="num mr-3 text-ink-soft">{i + 1}</span>{shortAddr(a)}{you(a)} <span className="text-ink-soft">{c.count} trades</span></span>
                <span className="num font-semibold">{tusd(c.volume)} tUSD</span>
              </li>
            ))}
            {trades !== null && traders.length === 0 && <li className="px-4 py-3 text-sm text-ink-soft">No trades in the last 7 days.</li>}
            {trades === null && <li className="px-4 py-3 text-sm text-ink-soft">Loading…</li>}
          </ol>
        </section>
      </div>
    </div>
  )
}
