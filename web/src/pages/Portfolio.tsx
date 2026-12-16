import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../state'
import { callboard, fetchTrades, outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { tusd } from '../lib/format'
import { crestFor, outcomeKind } from '../lib/groups'

interface Row { m: Market; yes: bigint; no: bigint; paid: bigint; received: bigint }

/** What a position is worth now: payout if resolved, otherwise shares × current price. */
function valueOf(r: Row): bigint {
  const o = outcomeOf(r.m)
  if (o === 'Yes') return r.yes
  if (o === 'No') return r.no
  if (o === 'Invalid') return (r.yes + r.no) / 2n
  const p = BigInt(priceYesBps(r.m))
  return (r.yes * p + r.no * (10000n - p)) / 10000n
}

function crestOf(m: Market) {
  if (!m.group) return ''
  const [, , home, away] = m.group.split('|')
  const k = outcomeKind(m)
  return k === 'home' ? crestFor(home) : k === 'away' ? crestFor(away) : ''
}

export function Portfolio() {
  const { wallet, markets, balance, ensureWallet, run, busy } = useApp()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [stats, setStats] = useState<{ markets: number; earned: bigint; claimable: bigint } | null>(null)

  useEffect(() => {
    if (!wallet || !markets) return
    let alive = true
    const cb = callboard()
    const since = Math.min(...markets.map((m) => Number(m.created_at)))
    // Only markets this wallet traded or created can hold its shares.
    fetchTrades(undefined, since).then((trades) => {
      const flows = new Map<string, { paid: bigint; received: bigint }>()
      for (const t of trades) {
        if (t.trader !== wallet.publicKey) continue
        const f = flows.get(String(t.id)) ?? { paid: 0n, received: 0n }
        if (t.buy) f.paid += t.amount; else f.received += t.amount
        flows.set(String(t.id), f)
      }
      const ids = new Set(flows.keys())
      for (const m of markets) if (m.creator === wallet.publicKey) ids.add(String(m.id))
      return Promise.all(markets.filter((m) => ids.has(String(m.id))).map(async (m) => {
        const p = (await cb.position({ id: m.id, user: wallet.publicKey })).result
        const f = flows.get(String(m.id)) ?? { paid: 0n, received: 0n }
        return { m, yes: p.yes, no: p.no, ...f }
      }))
    }).then((all) => { if (alive) setRows(all.filter((r) => r.yes > 0n || r.no > 0n)) })
      .catch(() => { if (alive) setRows([]) })
    cb.creator_stats({ creator: wallet.publicKey }).then((t) => { if (alive) setStats(t.result) })
    return () => { alive = false }
  }, [wallet, markets])

  if (!wallet) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="display text-5xl">Your portfolio</h1>
        <p className="mt-2 text-ink-soft">Start with 1,000 test dollars to trade and open markets.</p>
        <button onClick={() => ensureWallet()} className="mt-6 rounded-full bg-gradient-to-r from-sports to-stellar px-6 py-3 font-semibold text-paper shadow-md">Start with 1,000 test dollars</button>
      </div>
    )
  }

  const value = (rows ?? []).reduce((s, r) => s + valueOf(r), 0n)
  const net = (rows ?? []).reduce((s, r) => s + valueOf(r) + r.received - r.paid, 0n)
  const abs = (v: bigint) => (v < 0n ? -v : v)

  const claim = () => run('Claiming creator earnings', 'Creator earnings sent to your wallet.', async (w) => {
    const sent = await (await callboard(w).claim_creator_fees({ creator: w.publicKey })).signAndSend()
    return { result: sent.result, hash: sent.sendTransactionResponse?.hash }
  })

  const tile = 'rounded-2xl p-5 text-paper shadow-md'
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <h1 className="display text-5xl">Your portfolio</h1>
      <div className="grid gap-4 md:grid-cols-3">
        <div className={tile} style={{ background: 'linear-gradient(140deg,#2f6bff,#4b3cff)' }}>
          <p className="text-sm text-paper/80">Cash</p>
          <p className="num text-3xl font-bold">{balance === null ? '…' : tusd(balance)} <span className="text-base font-medium">tUSD</span></p>
        </div>
        <div className={tile} style={{ background: 'linear-gradient(140deg,#12b76a,#0e9f8f)' }}>
          <p className="text-sm text-paper/80">Positions worth now</p>
          <p className="num text-3xl font-bold">{rows ? tusd(value) : '…'} <span className="text-base font-medium">tUSD</span></p>
          {rows && rows.length > 0 && <p className="num mt-1 text-sm text-paper/90">{net >= 0n ? '+' : '−'}{tusd(abs(net))} tUSD profit or loss</p>}
        </div>
        <div className={`${tile} bg-board`}>
          <p className="text-sm text-paper/70">Earned as a creator ({stats?.markets ?? 0} markets)</p>
          <p className="num text-3xl font-bold text-amber">{stats ? tusd(stats.earned) : '…'} <span className="text-base font-medium">tUSD</span></p>
          <div className="mt-2 flex items-center gap-3 text-sm">
            <span>Ready: <span className="num font-semibold">{stats ? tusd(stats.claimable) : '…'}</span></span>
            <button onClick={claim} disabled={!!busy || !stats || stats.claimable <= 0n} className="rounded-full bg-amber px-3 py-1 font-semibold text-board disabled:opacity-40">Claim</button>
          </div>
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl bg-paper shadow-[0_1px_0_#dfe2f1,0_8px_24px_-12px_rgba(18,21,58,.18)]">
        <h2 className="border-b border-line px-5 py-3 font-semibold">Positions</h2>
        {rows === null ? <p className="p-5 text-sm text-ink-soft">Loading your positions…</p> : rows.length === 0 ? (
          <p className="p-5 text-sm text-ink-soft">No positions yet. <Link className="font-semibold text-sports underline" to="/sports">Call a match</Link> or <Link className="font-semibold text-sports underline" to="/">browse markets</Link>.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const o = outcomeOf(r.m)
              const v = valueOf(r)
              const pl = v + r.received - r.paid
              const crest = crestOf(r.m)
              return (
                <li key={String(r.m.id)} className="flex items-center gap-3 px-5 py-3">
                  {crest ? <img src={crest} alt="" className="h-9 w-9 shrink-0 object-contain" /> : <span className="h-9 w-9 shrink-0 rounded-full bg-chalk" />}
                  <div className="min-w-0 flex-1">
                    <Link to={`/m/${r.m.id}`} className="font-medium hover:underline">{r.m.question}</Link>
                    <p className="text-xs text-ink-soft">
                      {r.yes > 0n && <span className="num mr-2 font-semibold text-yes">{tusd(r.yes)} Yes</span>}
                      {r.no > 0n && <span className="num mr-2 font-semibold text-no">{tusd(r.no)} No</span>}
                      {o ? `Resolved ${o}` : `Yes now ${Math.round(priceYesBps(r.m) / 100)}¢`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-sm">
                    <p className="num font-semibold">{tusd(v)} tUSD</p>
                    <p className={`num text-xs font-semibold ${pl >= 0n ? 'text-yes' : 'text-no'}`}>{pl >= 0n ? '+' : '−'}{tusd(abs(pl))}</p>
                  </div>
                  {o && <Link to={`/m/${r.m.id}`} className="shrink-0 rounded-full bg-yes px-3 py-1 text-xs font-semibold text-paper">Redeem</Link>}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
