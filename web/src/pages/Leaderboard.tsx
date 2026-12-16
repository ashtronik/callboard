import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../state'
import { fetchTrades, type TradeEvent } from '../lib/chain'
import { config } from '../lib/config'
import { shortAddr, tusd } from '../lib/format'
import { PageTitle } from '../components/ui'
import deployment from '../../../deployments/testnet.json'


export function Leaderboard() {
  const { markets, address } = useApp()
  const [trades, setTrades] = useState<TradeEvent[] | null>(null)
  const since = useMemo(() => (markets?.length ? Math.min(...markets.map((m) => Number(m.created_at))) : undefined), [markets])
  useEffect(() => { if (since !== undefined) fetchTrades(undefined, since).then(setTrades).catch(() => setTrades([])) }, [since])

  const name = (a: string) => {
    if (a === address) return 'You'
    if (a === deployment.admin) return 'Callboard curated'
    return shortAddr(a)
  }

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

  return (
    <div className="page-in mx-auto max-w-[1200px] space-y-8 px-4 py-10 md:px-6">
      <PageTitle title="Leaderboard" sub="Creators earn 1% of every trade on the markets they open. Traders rank by volume." />

      {traders.length > 0 && (
        <section aria-label="Top traders podium" className="grid grid-cols-3 items-end gap-3">
          {[1, 0, 2].map((i) => !traders[i] ? <div key={`empty-${i}`} aria-hidden /> : (
            <div key={traders[i][0]} className="flex flex-col items-center justify-end rounded-t-xl border border-b-0 border-border bg-card p-4 text-center"
              style={{ minHeight: [168, 128, 108][i] }}>
              <span className={`num mb-2 text-[13px] font-semibold ${i === 0 ? 'text-brand' : 'text-text-2'}`}>#{i + 1}</span>
              <p className="max-w-full truncate font-semibold">{name(traders[i][0])}</p>
              <p className="num text-[13px] text-text-2">{tusd(traders[i][1].volume, 0)} tUSD</p>
            </div>
          ))}
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="overflow-hidden rounded-xl border border-border bg-card">
          <h2 className="border-b border-border px-5 py-3 font-semibold">Top market creators by earnings</h2>
          <ol className="divide-y divide-border">
            {creators.map(([a, c], i) => (
              <li key={a} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="num w-5 shrink-0 text-text-2">{i + 1}</span>
                  <span className="truncate">{name(a)}</span>
                  <span className="hidden shrink-0 text-text-2 sm:inline">{c.count} markets</span>
                </span>
                <span className="num shrink-0 font-semibold text-brand">{tusd(c.fees)} tUSD</span>
              </li>
            ))}
            {creators.length === 0 && <li className="px-5 py-3 text-sm text-text-2">No creators yet.</li>}
          </ol>
        </section>
        <section className="overflow-hidden rounded-xl border border-border bg-card ">
          <h2 className="border-b border-line px-5 py-3 font-semibold">Most active traders (last 7 days)</h2>
          <ol className="divide-y divide-line">
            {traders.map(([a, c], i) => (
              <li key={a} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="num w-5 shrink-0 text-ink-soft">{i + 1}</span>
                  <span className="truncate font-medium">{name(a)}</span>
                  <span className="hidden shrink-0 text-ink-soft sm:inline">{c.count} trades</span>
                </span>
                <span className="num shrink-0 font-semibold">{tusd(c.volume)} tUSD</span>
              </li>
            ))}
            {trades !== null && traders.length === 0 && <li className="px-5 py-3 text-sm text-ink-soft">No trades in the last 7 days.</li>}
            {trades === null && <li className="px-5 py-3 text-sm text-ink-soft">Loading…</li>}
          </ol>
        </section>
      </div>
      <p className="text-xs text-ink-soft">Contract {shortAddr(config.callboardId)} on Stellar testnet.</p>
    </div>
  )
}
