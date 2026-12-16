import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../state'
import { fetchTrades, type TradeEvent } from '../lib/chain'
import { config } from '../lib/config'
import { shortAddr, tusd } from '../lib/format'
import deployment from '../../../deployments/testnet.json'

const MEDALS = ['#ffc53d', '#c9d1e6', '#e19a5b']

export function Leaderboard() {
  const { markets, wallet } = useApp()
  const [trades, setTrades] = useState<TradeEvent[] | null>(null)
  const since = useMemo(() => (markets?.length ? Math.min(...markets.map((m) => Number(m.created_at))) : undefined), [markets])
  useEffect(() => { if (since !== undefined) fetchTrades(undefined, since).then(setTrades).catch(() => setTrades([])) }, [since])

  const name = (a: string) => {
    if (a === wallet?.publicKey) return 'You'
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
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <div>
        <h1 className="display text-5xl">Leaderboard</h1>
        <p className="mt-2 text-ink-soft">Creators earn 1% of every trade on the markets they open. Traders rank by volume.</p>
      </div>

      {traders.length > 0 && (
        <section aria-label="Top traders podium" className="grid grid-cols-3 items-end gap-3">
          {[1, 0, 2].map((i) => !traders[i] ? <div key={`empty-${i}`} aria-hidden /> : (
            <div key={traders[i][0]} className="rounded-t-2xl p-4 text-center text-paper shadow-md"
              style={{ background: `linear-gradient(160deg, ${['#7b5cff', '#2f6bff', '#ff4f8b'][i]}, #171a45)`, minHeight: [170, 130, 110][i] }}>
              <span className="num mx-auto mb-2 grid h-9 w-9 place-items-center rounded-full text-lg font-bold text-board" style={{ background: MEDALS[i] }}>{i + 1}</span>
              <p className="truncate font-semibold">{name(traders[i][0])}</p>
              <p className="num text-sm text-paper/80">{tusd(traders[i][1].volume, 0)} tUSD</p>
            </div>
          ))}
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="overflow-hidden rounded-2xl bg-board text-paper shadow-md">
          <h2 className="border-b border-board-edge px-5 py-3 font-semibold text-amber">Top market creators by earnings</h2>
          <ol className="divide-y divide-board-edge/60">
            {creators.map(([a, c], i) => (
              <li key={a} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold text-board" style={{ background: MEDALS[i] ?? '#2b2f6b', color: i < 3 ? '#171a45' : '#fff' }}>{i + 1}</span>
                  <span className="truncate">{name(a)}</span>
                  <span className="shrink-0 text-paper/50">{c.count} markets</span>
                </span>
                <span className="num font-semibold text-amber">{tusd(c.fees)} tUSD</span>
              </li>
            ))}
            {creators.length === 0 && <li className="px-5 py-3 text-sm text-paper/60">No creators yet.</li>}
          </ol>
        </section>
        <section className="overflow-hidden rounded-2xl bg-paper shadow-[0_1px_0_#dfe2f1,0_8px_24px_-12px_rgba(18,21,58,.18)]">
          <h2 className="border-b border-line px-5 py-3 font-semibold">Most active traders (last 7 days)</h2>
          <ol className="divide-y divide-line">
            {traders.map(([a, c], i) => (
              <li key={a} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="num w-5 shrink-0 text-ink-soft">{i + 1}</span>
                  <span className="truncate font-medium">{name(a)}</span>
                  <span className="shrink-0 text-ink-soft">{c.count} trades</span>
                </span>
                <span className="num font-semibold">{tusd(c.volume)} tUSD</span>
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
