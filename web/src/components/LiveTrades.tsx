import { displayQuestion } from '../lib/groups'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import clsx from 'clsx'
import { fetchTrades, txLink, type Market, type TradeEvent } from '../lib/chain'
import { shortAddr, tusd } from '../lib/format'
import { SectionHeader } from './ui'

function ago(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

/** The latest trades across every market; loads after the page and refreshes while visible. */
export function LiveTrades({ markets }: { markets: Market[] }) {
  const [trades, setTrades] = useState<TradeEvent[] | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const since = useMemo(() => (markets.length ? Math.min(...markets.map((m) => Number(m.created_at))) : 0), [markets.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map(markets.map((m) => [String(m.id), m])), [markets])

  useEffect(() => {
    if (!since) return
    let alive = true
    const load = () => fetchTrades(undefined, since)
      .then((t) => { if (alive) { setTrades(t.slice(-10).reverse()); setNow(Date.now()) } })
      .catch(() => { if (alive) setTrades((x) => x ?? []) })
    const first = setTimeout(load, 300) // after first paint
    const t = setInterval(() => { if (!document.hidden) load() }, 30_000)
    return () => { alive = false; clearTimeout(first); clearInterval(t) }
  }, [since])

  return (
    <section aria-label="Latest trades">
      <SectionHeader title="Latest trades" sub="Every trade is a Stellar transaction you can open" />
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="hidden grid-cols-[96px_1fr_110px_110px_90px] gap-4 border-b border-border px-5 py-2.5 text-[12px] text-muted md:grid">
          <span>Side</span><span>Market</span><span className="text-right">Amount (tUSD)</span><span>Trader</span><span className="text-right">When</span>
        </div>
        {trades === null ? (
          <div className="space-y-2 p-5">{Array.from({ length: 4 }, (_, i) => <div key={i} className="h-4 animate-pulse rounded bg-elevated" />)}</div>
        ) : trades.length === 0 ? (
          <p className="p-5 text-[14px] text-text-2">No trades in the last 7 days yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            <AnimatePresence initial={false}>
              {trades.map((t) => {
                const m = byId.get(String(t.id))
                return (
                  <motion.li key={t.txHash + t.shares} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                    className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-5 py-3 text-[13px] md:grid-cols-[96px_1fr_110px_110px_90px] md:items-center md:gap-4">
                    <span className={clsx('font-semibold', t.yes ? 'text-yes' : 'text-no')}>{t.buy ? 'Buy' : 'Sell'} {t.yes ? 'Yes' : 'No'}</span>
                    <span className="num text-right font-medium md:order-3">{tusd(t.amount)} <span className="font-normal text-text-2 md:hidden">tUSD</span></span>
                    <Link to={`/m/${t.id}`} className="col-span-2 min-w-0 truncate text-text-2 hover:underline md:order-2 md:col-span-1 md:text-text">{m ? displayQuestion(m) : `Market #${t.id}`}</Link>
                    <span className="num text-[12px] text-muted md:order-4 md:text-[13px] md:text-text-2">{shortAddr(t.trader)}</span>
                    <a href={txLink(t.txHash)} target="_blank" rel="noreferrer" className="text-right text-[12px] text-muted hover:text-text md:order-5 md:text-[13px] md:text-text-2">{ago(t.time, now)}</a>
                  </motion.li>
                )
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </section>
  )
}
