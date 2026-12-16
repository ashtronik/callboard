import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { fetchTrades, type Market, type TradeEvent } from '../lib/chain'
import { shortAddr, tusd } from '../lib/format'

/** The latest trades across every market, newest first; refreshes every 15 seconds. */
export function LiveTrades({ markets }: { markets: Market[] }) {
  const [trades, setTrades] = useState<TradeEvent[]>([])
  const since = useMemo(() => (markets.length ? Math.min(...markets.map((m) => Number(m.created_at))) : 0), [markets])
  const byId = useMemo(() => new Map(markets.map((m) => [String(m.id), m])), [markets])

  useEffect(() => {
    if (!since) return
    let alive = true
    const load = () => fetchTrades(undefined, since).then((t) => { if (alive) setTrades(t.slice(-8).reverse()) }).catch(() => {})
    load()
    const t = setInterval(load, 15_000)
    return () => { alive = false; clearInterval(t) }
  }, [since])

  if (trades.length === 0) return null
  return (
    <section aria-label="Latest trades" className="rounded-2xl bg-paper p-4 shadow-[0_1px_0_#dfe2f1,0_8px_24px_-12px_rgba(18,21,58,.18)]">
      <h2 className="mb-2 flex items-center gap-2 font-semibold">
        <span className="h-2 w-2 animate-pulse rounded-full bg-no" />Latest trades
      </h2>
      <ul className="divide-y divide-line text-sm">
        <AnimatePresence initial={false}>
          {trades.map((t) => {
            const m = byId.get(String(t.id))
            return (
              <motion.li key={t.txHash + t.shares} layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}
                className="flex items-center gap-3 py-2">
                <span className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${t.yes ? 'bg-yes-soft text-yes' : 'bg-no-soft text-no'}`}>{t.buy ? 'Bought' : 'Sold'} {t.yes ? 'Yes' : 'No'}</span>
                <Link to={`/m/${t.id}`} className="min-w-0 flex-1 truncate hover:underline">{m?.question ?? `Market #${t.id}`}</Link>
                <span className="num shrink-0 font-semibold">{tusd(t.amount, 0)} tUSD</span>
                <span className="hidden shrink-0 text-xs text-ink-soft sm:inline">{shortAddr(t.trader)}</span>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
    </section>
  )
}
