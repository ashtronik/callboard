import { displayQuestion } from '../lib/groups'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../state'
import { callboard, fetchTrades, outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { tusd } from '../lib/format'
import { crestFor, outcomeKind } from '../lib/groups'
import { PageTitle, buttonPrimary } from '../components/ui'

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
  const { address, markets, balance, openSignIn, run, busy } = useApp()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [stats, setStats] = useState<{ markets: number; earned: bigint; claimable: bigint } | null>(null)

  useEffect(() => {
    if (!address || !markets) return
    let alive = true
    const cb = callboard()
    const since = Math.min(...markets.map((m) => Number(m.created_at)))
    // Only markets this wallet traded or created can hold its shares.
    fetchTrades(undefined, since).then((trades) => {
      const flows = new Map<string, { paid: bigint; received: bigint }>()
      for (const t of trades) {
        if (t.trader !== address) continue
        const f = flows.get(String(t.id)) ?? { paid: 0n, received: 0n }
        if (t.buy) f.paid += t.amount; else f.received += t.amount
        flows.set(String(t.id), f)
      }
      const ids = new Set(flows.keys())
      for (const m of markets) if (m.creator === address) ids.add(String(m.id))
      return Promise.all(markets.filter((m) => ids.has(String(m.id))).map(async (m) => {
        const p = (await cb.position({ id: m.id, user: address })).result
        const f = flows.get(String(m.id)) ?? { paid: 0n, received: 0n }
        return { m, yes: p.yes, no: p.no, ...f }
      }))
    }).then((all) => { if (alive) setRows(all.filter((r) => r.yes > 0n || r.no > 0n)) })
      .catch(() => { if (alive) setRows([]) })
    cb.creator_stats({ creator: address }).then((t) => { if (alive) setStats(t.result) })
    return () => { alive = false }
  }, [address, markets])

  if (!address) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="display text-[30px] md:text-[38px]">Your portfolio</h1>
        <p className="mt-2 text-text-2">Sign in to see your positions, balance and earnings. New accounts start with 1,000 tUSD.</p>
        <button onClick={openSignIn} className={`mt-6 ${buttonPrimary} px-6 py-3`}>Sign in</button>
      </div>
    )
  }

  const value = (rows ?? []).reduce((s, r) => s + valueOf(r), 0n)
  const net = (rows ?? []).reduce((s, r) => s + valueOf(r) + r.received - r.paid, 0n)
  const abs = (v: bigint) => (v < 0n ? -v : v)

  const claim = () => run('Claiming creator earnings', 'Creator earnings sent to your wallet.', 'claim_creator_fees', {})

  const total = balance === null || rows === null ? null : balance + value
  const signed = (v: bigint) => `${v >= 0n ? '+' : '−'}${tusd(abs(v))}`
  return (
    <div className="page-in mx-auto max-w-[1200px] space-y-6 px-4 py-8 md:px-6 md:py-10">
      <PageTitle title="Portfolio" />

      {/* Primary: what the account is worth. */}
      <section aria-label="Account value" className="rounded-2xl border border-border bg-surface">
        <div className="grid gap-6 p-5 md:grid-cols-[1.3fr_1fr_1fr_1fr] md:items-end md:p-6">
          <div>
            <p className="text-[13px] font-medium text-text-2">Total value</p>
            <p className="num mt-1 text-[34px] font-bold leading-none tracking-[-0.02em] md:text-[40px]">{total === null ? '…' : tusd(total)} <span className="text-[16px] font-medium text-text-2">tUSD</span></p>
            {rows && rows.length > 0 && <p className={`num mt-2 text-[14px] font-semibold ${net >= 0n ? 'text-yes' : 'text-no'}`}>{signed(net)} tUSD open profit / loss</p>}
          </div>
          <div className="md:border-l md:border-border md:pl-6">
            <p className="text-[12px] text-text-2">Cash</p>
            <p className="num mt-1 text-[20px] font-semibold">{balance === null ? '…' : tusd(balance)}</p>
          </div>
          <div className="md:border-l md:border-border md:pl-6">
            <p className="text-[12px] text-text-2">In positions</p>
            <p className="num mt-1 text-[20px] font-semibold">{rows ? tusd(value) : '…'}</p>
          </div>
          <div className="md:border-l md:border-border md:pl-6">
            <p className="text-[12px] text-text-2">Open positions</p>
            <p className="num mt-1 text-[20px] font-semibold">{rows ? rows.length : '…'}</p>
          </div>
        </div>
      </section>

      <section aria-label="Positions">
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">Positions</h2>
          <p className="text-[12px] text-text-2">Value = shares × current price · a winning share pays 1 tUSD</p>
        </div>
        {rows === null ? <div className="h-24 animate-pulse rounded-xl border border-border bg-card" /> : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-hover p-6 text-[14px] text-text-2">
            No positions yet. <Link className="font-semibold text-brand hover:underline" to="/sports">Call a match</Link> or <Link className="font-semibold text-brand hover:underline" to="/">browse markets</Link>.
          </div>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => {
              const o = outcomeOf(r.m)
              const v = valueOf(r)
              const pl = v + r.received - r.paid
              const crest = crestOf(r.m)
              const yesNow = Math.round(priceYesBps(r.m) / 100)
              const sides = [r.yes > 0n && { yes: true, shares: r.yes, price: yesNow }, r.no > 0n && { yes: false, shares: r.no, price: 100 - yesNow }].filter(Boolean) as { yes: boolean; shares: bigint; price: number }[]
              return (
                <li key={String(r.m.id)} className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-border-hover">
                  <div className="flex items-start gap-3">
                    {crest && <img src={crest} alt="" className="mt-0.5 h-8 w-8 shrink-0 object-contain" />}
                    <div className="min-w-0 flex-1">
                      <Link to={`/m/${r.m.id}`} className="text-[15px] font-semibold leading-snug hover:underline">{displayQuestion(r.m)}</Link>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {sides.map((sd) => (
                          <span key={String(sd.yes)} className={`num rounded-md px-2 py-0.5 text-[12px] font-semibold ${sd.yes ? 'bg-yes-soft text-yes' : 'bg-no-soft text-no'}`}>
                            {sd.yes ? 'YES' : 'NO'} · {tusd(sd.shares)} shares{!o && ` · now ${sd.price}¢`}
                          </span>
                        ))}
                        {o && <span className="rounded-md bg-elevated px-2 py-0.5 text-[12px] font-semibold text-text-2">Resolved {o}</span>}
                      </div>
                    </div>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3 text-[13px] sm:grid-cols-4">
                    <div><dt className="text-text-2">Paid</dt><dd className="num font-semibold">{tusd(r.paid)}</dd></div>
                    <div><dt className="text-text-2">{o ? 'Payout' : 'Value now'}</dt><dd className="num font-semibold">{tusd(v)}</dd></div>
                    <div><dt className="text-text-2">If right</dt><dd className="num font-semibold">{o ? '—' : tusd(r.yes > r.no ? r.yes : r.no)}</dd></div>
                    <div className="flex items-end justify-between gap-2">
                      <div><dt className="text-text-2">P/L</dt><dd className={`num font-semibold ${pl >= 0n ? 'text-yes' : 'text-no'}`}>{signed(pl)}</dd></div>
                      <Link to={`/m/${r.m.id}`} className="shrink-0 rounded-md bg-brand-strong px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-brand-hover">{o ? 'Redeem' : 'Sell / trade'}</Link>
                    </div>
                  </dl>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Secondary: creator economics. */}
      <section aria-label="Creator earnings" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface px-5 py-4">
        <div>
          <h2 className="text-[15px] font-semibold">Creator earnings</h2>
          <p className="mt-0.5 text-[13px] text-text-2">1% of every trade on the {stats?.markets ?? 0} market{stats?.markets === 1 ? '' : 's'} you opened, recorded on chain.</p>
        </div>
        <div className="flex items-center gap-5 text-[13px]">
          <div><p className="text-text-2">Earned</p><p className="num text-[16px] font-semibold">{stats ? tusd(stats.earned) : '…'}</p></div>
          <div><p className="text-text-2">Ready to claim</p><p className="num text-[16px] font-semibold">{stats ? tusd(stats.claimable) : '…'}</p></div>
          <button onClick={claim} disabled={!!busy || !stats || stats.claimable <= 0n} className="rounded-md bg-brand-strong px-3 py-2 font-semibold text-white hover:bg-brand-hover disabled:opacity-40">Claim</button>
        </div>
      </section>
    </div>
  )
}
