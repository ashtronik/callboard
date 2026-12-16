import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../state'
import { callboard, fetchTrades, outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { cents, tusd } from '../lib/format'

interface Row { m: Market; yes: bigint; no: bigint }

export function Portfolio() {
  const { wallet, markets, ensureWallet, run, busy } = useApp()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [stats, setStats] = useState<{ markets: number; earned: bigint; claimable: bigint } | null>(null)

  useEffect(() => {
    if (!wallet || !markets) return
    let alive = true
    const cb = callboard()
    // Only markets this wallet traded or created can hold its shares.
    const since = Math.min(...markets.map((m) => Number(m.created_at)))
    fetchTrades(undefined, since).then((trades) => {
      const ids = new Set(trades.filter((t) => t.trader === wallet.publicKey).map((t) => String(t.id)))
      for (const m of markets) if (m.creator === wallet.publicKey) ids.add(String(m.id))
      return Promise.all(markets.filter((m) => ids.has(String(m.id))).map(async (m) => {
      const p = (await cb.position({ id: m.id, user: wallet.publicKey })).result
      return { m, yes: p.yes, no: p.no }
      }))
    }).then((all) => { if (alive) setRows(all.filter((r) => r.yes > 0n || r.no > 0n)) })
      .catch(() => { if (alive) setRows([]) })
    cb.creator_stats({ creator: wallet.publicKey }).then((t) => { if (alive) setStats(t.result) })
    return () => { alive = false }
  }, [wallet, markets])

  if (!wallet) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="display text-4xl">Your portfolio</h1>
        <p className="mt-2 text-ink-soft">Start with 1,000 test dollars to trade and open markets.</p>
        <button onClick={() => ensureWallet()} className="mt-6 rounded-lg bg-ink px-5 py-3 font-semibold text-paper">Start with 1,000 test dollars</button>
      </div>
    )
  }

  const value = (rows ?? []).reduce((s, r) => {
    const o = outcomeOf(r.m)
    const p = BigInt(priceYesBps(r.m))
    if (o === 'Yes') return s + r.yes
    if (o === 'No') return s + r.no
    if (o === 'Invalid') return s + (r.yes + r.no) / 2n
    return s + (r.yes * p + r.no * (10000n - p)) / 10000n
  }, 0n)

  const claim = () => run('Claiming creator earnings', 'Creator earnings sent to your wallet.', async (w) => {
    const sent = await (await callboard(w).claim_creator_fees({ creator: w.publicKey })).signAndSend()
    return { result: sent.result, hash: sent.sendTransactionResponse?.hash }
  })

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <h1 className="display text-4xl">Your portfolio</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl bg-paper p-5 ring-1 ring-line">
          <p className="text-sm text-ink-soft">Positions worth now</p>
          <p className="num text-3xl font-semibold">{rows ? tusd(value) : '…'} tUSD</p>
        </div>
        <div className="rounded-xl bg-board p-5 text-paper">
          <p className="text-sm text-paper/70">Creator earnings from {stats?.markets ?? 0} markets</p>
          <p className="num text-3xl font-semibold text-amber">{stats ? tusd(stats.earned) : '…'} tUSD</p>
          <div className="mt-2 flex items-center gap-3 text-sm">
            <span>Ready to claim: <span className="num font-semibold">{stats ? tusd(stats.claimable) : '…'}</span></span>
            <button onClick={claim} disabled={!!busy || !stats || stats.claimable <= 0n} className="rounded-md bg-amber px-3 py-1 font-semibold text-board disabled:opacity-40">Claim</button>
          </div>
        </div>
      </div>
      <section className="rounded-xl bg-paper ring-1 ring-line">
        <h2 className="border-b border-line px-4 py-3 font-semibold">Positions</h2>
        {rows === null ? <p className="p-4 text-sm text-ink-soft">Loading…</p> : rows.length === 0 ? (
          <p className="p-4 text-sm text-ink-soft">No positions yet. <Link className="underline" to="/">Find a market</Link> and make your first call.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const o = outcomeOf(r.m)
              return (
                <li key={String(r.m.id)} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <Link to={`/m/${r.m.id}`} className="font-medium hover:underline">{r.m.question}</Link>
                  <span className="text-sm">
                    {r.yes > 0n && <span className="num mr-3 font-semibold text-yes">{tusd(r.yes)} Yes</span>}
                    {r.no > 0n && <span className="num mr-3 font-semibold text-no">{tusd(r.no)} No</span>}
                    <span className="text-ink-soft">{o ? `Resolved ${o}` : `Yes at ${cents(priceYesBps(r.m))}¢`}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
