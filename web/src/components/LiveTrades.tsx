import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { loadLatest, type Did } from '../lib/activity'
import { txLink, type Market } from '../lib/chain'
import { shortAddr, tusdDown } from '../lib/format'
import { displayQuestion } from '../lib/groups'
import { useNow } from '../lib/useMatch'
import { SectionHeader } from './ui'

const EVERY = 30_000

function ago(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

const COLUMNS = 'md:grid-cols-[96px_1fr_130px_100px_80px] md:gap-4'

/** The latest trades of both kinds of bet; loads after the page and refreshes while visible. */
export function LiveTrades({ markets, count = 10 }: { markets: Market[] | null; count?: number }) {
  const [trades, setTrades] = useState<Did[] | null>(null)
  const [down, setDown] = useState(false)
  const now = useNow(15_000)
  useEffect(() => {
    let alive = true
    const load = () => loadLatest().then((all) => { if (alive) { setTrades(all.filter((d) => d.kind === 'trade').slice(0, count)); setDown(false) } }, () => { if (alive) setDown(true) })
    const first = setTimeout(load, 300) // after first paint
    const t = setInterval(() => { if (!document.hidden) load() }, EVERY)
    window.addEventListener('online', load)
    return () => { alive = false; clearTimeout(first); clearInterval(t); window.removeEventListener('online', load) }
  }, [count])
  const about = (d: Did) => {
    if (d.of === 'bet') return d.question ?? `Bet ${d.id}`
    const m = markets?.find((x) => x.id === d.id)
    return <Link to={`/m/${d.id}`} className="hover:underline">{m ? displayQuestion(m) : `Market ${d.id}`}</Link>
  }

  return (
    <section aria-label="Latest trades">
      <SectionHeader title="Latest trades" sub="Every trade is a Stellar transaction you can open" />
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {!trades ? (down ? <p role="status" className="p-5 text-[14px] text-text-2">Trades can’t be read right now. We keep trying.</p>
          : <div role="status" aria-label="Loading trades" className="space-y-2 p-5">{Array.from({ length: 4 }, (_, i) => <div key={i} className="h-4 animate-pulse rounded bg-elevated" />)}</div>)
          : !trades.length ? <p className="p-5 text-[14px] text-text-2">No trades in the last 7 days.</p> : (
            <>
              <div className={clsx('hidden border-b border-border px-5 py-2.5 text-[12px] text-muted md:grid', COLUMNS)}>
                <span>Side</span><span>Bet</span><span className="text-right">Amount, tUSD</span><span>Who</span><span className="text-right">When</span>
              </div>
              <ul className="divide-y divide-border">
                {trades.map((t) => (
                  <li key={`${t.hash} ${t.of} ${t.id} ${t.who}`} className={clsx('grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 px-5 py-3 text-[13px] md:items-center', COLUMNS)}>
                    <span className={clsx('font-semibold', t.yes ? 'text-yes' : 'text-no')}>{t.buy ? 'Bought' : 'Sold'} {t.yes ? 'Yes' : 'No'}</span>
                    <span className="num text-right font-medium md:order-3">{tusdDown(t.amount)}<span className="font-normal text-text-2 md:hidden"> tUSD</span></span>
                    <span className="col-span-2 min-w-0 break-words text-text-2 md:order-2 md:col-span-1 md:text-text">{about(t)}</span>
                    <span className="num text-text-2 md:order-4">{shortAddr(t.who)}</span>
                    <a href={txLink(t.hash)} target="_blank" rel="noreferrer" aria-label={`${ago(t.time, now)}, see it on Stellar`} className="-my-1.5 py-1.5 text-right text-text-2 underline hover:text-text md:order-5">{ago(t.time, now)}</a>
                  </li>
                ))}
              </ul>
            </>
          )}
      </div>
    </section>
  )
}
