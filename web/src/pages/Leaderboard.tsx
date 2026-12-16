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

  const totalVol = traders.reduce((x, [, c]) => x + c.volume, 0n)
  const share = (v: bigint) => (totalVol > 0n ? Math.round(Number((v * 1000n) / totalVol) / 10) : 0)

  return (
    <div className="page-in mx-auto max-w-[1200px] space-y-8 px-4 py-8 md:px-6 md:py-10">
      <PageTitle title="Leaderboard" sub="Creators earn 1% of every trade on the markets they open. Traders rank by volume." />

      {traders.length > 0 && (
        <section aria-label="Top traders" className="grid gap-3 md:grid-cols-[1.4fr_1fr]">
          <div className="rounded-2xl border border-brand/40 bg-surface p-5 md:p-6">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-brand">#1 trader · last 7 days</p>
            <p className="mt-3 truncate text-[22px] font-semibold md:text-[26px]">{name(traders[0][0])}</p>
            <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
              <div><p className="num text-[30px] font-bold leading-none tracking-[-0.02em]">{tusd(traders[0][1].volume, 0)}</p><p className="mt-1 text-[12px] text-text-2">tUSD traded</p></div>
              <div><p className="num text-[30px] font-bold leading-none">{traders[0][1].count}</p><p className="mt-1 text-[12px] text-text-2">trades</p></div>
              <div><p className="num text-[30px] font-bold leading-none">{share(traders[0][1].volume)}%</p><p className="mt-1 text-[12px] text-text-2">of all volume</p></div>
            </div>
          </div>
          <div className="grid gap-3">
            {[1, 2].map((i) => traders[i] && (
              <div key={traders[i][0]} className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-5 py-4">
                <div className="flex min-w-0 items-center gap-4">
                  <span className="num text-[22px] font-bold text-text-2">#{i + 1}</span>
                  <div className="min-w-0"><p className="truncate font-semibold">{name(traders[i][0])}</p><p className="num text-[12px] text-text-2">{traders[i][1].count} trades · {share(traders[i][1].volume)}% of volume</p></div>
                </div>
                <p className="num shrink-0 text-[18px] font-semibold">{tusd(traders[i][1].volume, 0)}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Board title="Most active traders" sub="Volume traded in the last 7 days (testnet RPC keeps 7 days of trade history)"
          rows={traders.map(([a, c]) => ({ key: a, who: name(a), detail: `${c.count} trades`, value: c.volume }))}
          empty={trades === null ? 'Loading…' : 'No trades in the last 7 days.'} />
        <Board title="Top market creators" sub="Fees earned: 1% of every trade on their markets, all time"
          rows={creators.map(([a, c]) => ({ key: a, who: name(a), detail: `${c.count} markets · ${tusd(c.volume, 0)} tUSD volume`, value: c.fees }))}
          empty="No creators yet." digits={2} />
      </div>
      <p className="text-xs text-ink-soft">Contract {shortAddr(config.callboardId)} on Stellar testnet.</p>
    </div>
  )
}

/** Ranked list with a bar showing each row against the leader. Top three ranks are emphasized. */
function Board({ title, sub, rows, empty, digits = 0 }: { title: string; sub: string; rows: { key: string; who: string; detail: string; value: bigint }[]; empty: string; digits?: number }) {
  const top = rows[0]?.value ?? 0n
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <header className="border-b border-border px-5 py-3">
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-0.5 text-[12px] text-text-2">{sub}</p>
      </header>
      <ol className="divide-y divide-border">
        {rows.map((r, i) => (
          <li key={r.key} className="px-5 py-3">
            <div className="flex items-center justify-between gap-3 text-[14px]">
              <span className="flex min-w-0 items-center gap-3">
                <span className={`num w-6 shrink-0 font-semibold ${i < 3 ? 'text-text' : 'text-text-2'}`}>{i + 1}</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{r.who}</span>
                  <span className="block truncate text-[12px] text-text-2">{r.detail}</span>
                </span>
              </span>
              <span className="num shrink-0 font-semibold">{tusd(r.value, digits)} <span className="text-[12px] font-normal text-text-2">tUSD</span></span>
            </div>
            <div className="ml-9 mt-2 h-1 overflow-hidden rounded-full bg-elevated" aria-hidden>
              <div className={`h-full rounded-full ${i === 0 ? 'bg-brand' : 'bg-brand/45'}`} style={{ width: `${top > 0n ? Math.max(2, Number((r.value * 100n) / top)) : 0}%` }} />
            </div>
          </li>
        ))}
        {rows.length === 0 && <li className="px-5 py-3 text-sm text-text-2">{empty}</li>}
      </ol>
    </section>
  )
}
