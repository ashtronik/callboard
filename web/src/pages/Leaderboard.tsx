import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../state'
import { fetchTrades, type TradeEvent } from '../lib/chain'
import { config } from '../lib/config'
import { shortAddr, tusd } from '../lib/format'
import { PageTitle } from '../components/ui'
import { Trophy } from '../components/icons'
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
        <section aria-label="Top three traders" className="panel-glow relative overflow-hidden rounded-3xl border border-border px-4 pb-0 pt-8 md:px-10">
          <p className="text-center text-[12px] font-semibold uppercase tracking-[0.12em] text-text-2">Top traders · last 7 days</p>
          <div className="mx-auto mt-6 grid max-w-[880px] grid-cols-3 items-end gap-2 md:gap-5">
            {[1, 0, 2].map((i) => {
              const t = traders[i]
              if (!t) return <div key={`empty-${i}`} aria-hidden />
              const rank = (i + 1) as 1 | 2 | 3
              const style = [
                { h: 'h-[150px] md:h-[190px]', ring: 'ring-[#f0b429]/60', glow: 'shadow-[0_-20px_60px_-20px_rgb(240_180_41/0.55)]', col: 'from-[#f0b429]/25', text: 'text-[#ffd666]' },
                { h: 'h-[110px] md:h-[140px]', ring: 'ring-[#b9c3d1]/50', glow: 'shadow-[0_-20px_50px_-24px_rgb(185_195_209/0.45)]', col: 'from-[#b9c3d1]/20', text: 'text-[#dfe6ef]' },
                { h: 'h-[90px] md:h-[110px]', ring: 'ring-[#d9844a]/55', glow: 'shadow-[0_-20px_50px_-24px_rgb(217_132_74/0.45)]', col: 'from-[#d9844a]/22', text: 'text-[#f3b07c]' },
              ][i]
              return (
                <div key={t[0]} className="flex flex-col items-center text-center">
                  <Trophy rank={rank} size={rank === 1 ? 64 : 48} />
                  <span className={`mt-2 grid h-11 w-11 place-items-center rounded-full bg-elevated text-[13px] font-bold ring-2 md:h-14 md:w-14 md:text-[15px] ${style.ring} ${style.text}`}>
                    {name(t[0]) === 'You' ? 'You' : t[0].slice(0, 2)}
                  </span>
                  <p className="mt-2 max-w-full truncate text-[13px] font-semibold md:text-[15px]">{name(t[0])}</p>
                  <p className="num text-[15px] font-bold md:text-[20px]">{tusd(t[1].volume, 0)} <span className="text-[11px] font-medium text-text-2">tUSD</span></p>
                  <p className="num text-[11px] text-text-2 md:text-[12px]">{t[1].count} trades · {share(t[1].volume)}%</p>
                  <div className={`mt-3 w-full rounded-t-xl border border-b-0 border-white/10 bg-gradient-to-b to-transparent ${style.col} ${style.h} ${style.glow} flex items-start justify-center pt-3`}>
                    <span className={`num text-[30px] font-black md:text-[44px] ${style.text}`}>{rank}</span>
                  </div>
                </div>
              )
            })}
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
                {i < 3 ? <span className="w-6 shrink-0"><Trophy rank={(i + 1) as 1 | 2 | 3} size={24} /></span> : <span className="num w-6 shrink-0 text-center font-semibold text-text-2">{i + 1}</span>}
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
