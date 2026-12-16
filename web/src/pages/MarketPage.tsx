import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import clsx from 'clsx'
import { useApp } from '../state'
import {
  callboard, contractLink, fetchHistory, fetchMarket, oraclePrice, outcomeOf, priceYesBps, txLink, type Settlement,
  type Market, type TradeEvent,
} from '../lib/chain'
import { config } from '../lib/config'
import { cents, dateTime, humanRules, shortAddr, timeLeft, tusd } from '../lib/format'
import { EstimatePanel } from '../components/EstimatePanel'
import { buttonPrimary, buttonSmall } from '../components/ui'
import { TradePanel } from '../components/TradePanel'
import type { ActionArgs, ActionName } from '../lib/actions'
import { ShareButton } from '../components/ShareButton'
import { categoryOf } from '../lib/categories'
import { Crest } from '../components/MatchCard'
import { LEAGUES, groupEvents, outcomeKind } from '../lib/groups'

type Position = { yes: bigint; no: bigint }

function PriceChart({ m, trades, openingBps }: { m: Market; trades: TradeEvent[]; openingBps: number | null }) {
  const { now } = useApp()
  const data = useMemo(() => {
    const opening = { t: Number(m.created_at) * 1000, p: (openingBps ?? (trades.length ? 5000 : priceYesBps(m))) / 100 }
    const pts = trades.map((t) => ({ t: t.time, p: t.priceYesBps / 100 }))
    const latest = { t: Math.max(opening.t, Math.min(now, Number(m.close_time) * 1000)), p: priceYesBps(m) / 100 }
    return [opening, ...pts, latest]
  }, [m, trades, openingBps, now])
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" tick={{ fontSize: 11, fill: '#6f7c74' }} stroke="#dce4de"
            tickFormatter={(v) => {
              const short = now - Number(m.created_at) * 1000 < 2 * 86400_000
              return short
                ? new Date(v).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                : new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            }} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6f7c74' }} stroke="#dce4de" tickFormatter={(v) => `${v}%`} />
          <Tooltip contentStyle={{ background: '#ffffff', border: '1px solid #dce4de', borderRadius: 8, color: '#17221c', fontSize: 12 }} labelStyle={{ color: '#5f6d65' }} itemStyle={{ color: '#267f58' }} cursor={{ stroke: '#c2cec5' }} formatter={(v) => [`${Number(v).toFixed(1)}%`, 'Yes']} labelFormatter={(v) => new Date(v as number).toLocaleString()} />
          <Area type="stepAfter" dataKey="p" stroke="#2f9468" strokeWidth={2} fill="#2f9468" fillOpacity={0.08} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

function Resolution({ m, position, onDone }: { m: Market; position: Position; onDone: () => void }) {
  const { run, busy, address, now } = useApp()
  const closed = Number(m.close_time) * 1000 <= now
  const outcome = outcomeOf(m)
  const [cfg, setCfg] = useState<{ bond: bigint; window: bigint } | null>(null)
  useEffect(() => { callboard().get_config().then((t) => setCfg({ bond: t.result.bond, window: t.result.dispute_window })).catch(() => {}) }, [])
  if (!closed && !outcome) return null

  const act = <N extends ActionName>(label: string, done: string, name: N, args: ActionArgs[N]) => run(label, done, name, args).then(onDone)
  const prop = m.proposal.tag === 'Active' ? m.proposal.values[0] : null
  const windowEnds = prop && cfg ? Number(prop.at + cfg.window) * 1000 : 0
  const hasPosition = position.yes > 0n || position.no > 0n
  const isCreator = address === m.creator
  const poolLeft = m.pool_yes > 0n || m.pool_no > 0n

  return (
    <section className="rounded-xl border border-border bg-card p-4 " aria-label="Resolution">
      <h2 className="mb-2 font-semibold">Resolution</h2>
      {outcome ? (
        <p className="text-sm">Resolved <strong className={outcome === 'Yes' ? 'text-yes' : outcome === 'No' ? 'text-no' : ''}>{outcome}</strong>.{' '}
          {outcome === 'Invalid' ? 'Every share pays 0.50 tUSD.' : `Each ${outcome} share pays 1 tUSD.`}</p>
      ) : m.kind.tag === 'Price' ? (
        <>
          <p className="text-sm text-ink-soft">Trading is closed. Anyone can settle this market: the contract reads Reflector’s price for the close time, checks it against RedStone, and refuses if either is stale or they disagree by more than 1%.</p>
          <button disabled={!!busy} onClick={() => act('Settling from oracles', 'Market settled from oracle prices.', 'settle_price', { id: m.id })} className={`mt-3 ${buttonPrimary}`}>Settle now</button>
        </>
      ) : m.status.tag === 'Open' ? (
        <>
          <p className="text-sm text-ink-soft">Trading is closed. Propose the result with a {cfg ? tusd(cfg.bond, 0) : '…'} tUSD bond. If nobody disputes it within {cfg ? Number(cfg.window) / 3600 : '…'}h, it becomes final and you get the bond back.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(['Yes', 'No', 'Invalid'] as const).map((o) => (
              <button key={o} disabled={!!busy} onClick={() => act('Proposing result', `Proposed ${o}.`, 'propose', { id: m.id, outcome: o })} className={buttonSmall}>Propose {o}</button>
            ))}
          </div>
        </>
      ) : m.status.tag === 'Proposed' && prop ? (
        <>
          <p className="text-sm">Proposed <strong>{prop.outcome.tag}</strong> by {shortAddr(prop.proposer)}. {now < windowEnds ? `Dispute window ends ${new Date(windowEnds).toLocaleTimeString()}.` : 'Dispute window is over.'}</p>
          <div className="mt-3 flex gap-2">
            {now < windowEnds ? (
              <button disabled={!!busy} onClick={() => act('Disputing', 'Dispute filed. The council will rule.', 'dispute', { id: m.id })} className={`${buttonSmall} text-no`}>Dispute with a {cfg ? tusd(cfg.bond, 0) : ''} tUSD bond</button>
            ) : (
              <button disabled={!!busy} onClick={() => act('Finalizing', 'Result is final.', 'finalize', { id: m.id })} className={buttonPrimary}>Finalize result</button>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-ink-soft">Disputed. The council (the Callboard admin key in this testnet version) will rule; the side that was right takes both bonds.</p>
      )}
      {outcome && (hasPosition || (isCreator && poolLeft)) && (
        <div className="mt-3 flex gap-2">
          {isCreator && poolLeft && (
            <button disabled={!!busy} onClick={() => act('Collecting pool shares', 'Pool shares moved to your position.', 'claim_pool', { id: m.id })} className={buttonSmall}>Collect pool shares</button>
          )}
          {hasPosition && (
            <button disabled={!!busy} onClick={() => act('Redeeming', 'Winnings sent to your wallet.', 'redeem', { id: m.id })} className={buttonPrimary}>Redeem</button>
          )}
        </div>
      )}
    </section>
  )
}

function OracleStrip({ m, settlement }: { m: Market; settlement: Settlement | null }) {
  const [live, setLive] = useState<{ price: number; time: number } | null>(null)
  const spec = m.kind.tag === 'Price' ? m.kind.values[0] : null
  const feed = spec ? String(spec.asset) : ''
  useEffect(() => {
    if (!feed || settlement) return
    let alive = true
    const load = () => oraclePrice(feed).then((p) => { if (alive) setLive(p) }).catch(() => {})
    load()
    const t = setInterval(load, 30_000)
    return () => { alive = false; clearInterval(t) }
  }, [feed, settlement])
  if (!spec) return null
  const strike = Number(spec.strike) / 1e14
  const fmt = (v: number) => `$${v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 4 : 2 })}`
  const side = spec.above ? 'above' : 'below'
  return (
    <section aria-label="Oracle prices" className="grid gap-3 rounded-xl border border-border bg-surface p-4 text-text sm:grid-cols-3">
      <div><p className="text-xs text-text-2">Resolves YES if {feed} is {side}</p><p className="num text-2xl font-bold">{fmt(strike)}</p></div>
      {settlement && settlement.via === 'oracle' ? (
        <>
          <div><p className="text-xs text-text-2">Reflector at close</p><p className="num text-2xl font-bold">{fmt(settlement.price)}</p></div>
          <div><p className="text-xs text-text-2">RedStone cross-check</p><p className="num text-2xl font-bold">{settlement.checkPrice ? fmt(settlement.checkPrice) : 'No fresh reading'}</p></div>
        </>
      ) : (
        <div className="sm:col-span-2">
          <p className="text-xs text-text-2">{feed} now on Reflector</p>
          <p className="num text-2xl font-bold">{live ? fmt(live.price) : '…'}
            {live && <span className={`ml-2 text-sm font-semibold ${(spec.above ? live.price > strike : live.price < strike) ? 'text-yes' : 'text-no'}`}>{(spec.above ? live.price > strike : live.price < strike) ? 'YES if it closed now' : 'NO if it closed now'}</span>}
          </p>
          {live && <p className="text-xs text-text-2">Updated {new Date(live.time).toLocaleTimeString()}</p>}
        </div>
      )}
    </section>
  )
}

function MatchHeader({ m }: { m: Market }) {
  const { markets } = useApp()
  const ev = useMemo(() => groupEvents((markets ?? []).filter((x) => x.group === m.group))[0], [markets, m.group])
  if (!ev) return null
  const league = LEAGUES[ev.league]
  const mine = outcomeKind(m)
  const tabs = [
    { k: 'home', label: `${ev.home} win`, mk: ev.homeMkt },
    { k: 'draw', label: 'Draw', mk: ev.drawMkt },
    { k: 'away', label: `${ev.away} win`, mk: ev.awayMkt },
  ].filter((t) => t.mk)
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex items-center justify-between px-5 pt-4 text-[12px] text-text-2">
        <span className="font-medium">{league?.name ?? ev.league}</span>
        <span>Kick-off {new Date(ev.kickoff * 1000).toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-5">
        <div className="flex items-center gap-3"><Crest src={ev.homeImg} name={ev.home} size={44} /><span className="text-[20px] font-semibold md:text-[24px]">{ev.home}</span></div>
        <span className="text-[13px] text-muted">vs</span>
        <div className="flex items-center justify-end gap-3"><span className="text-right text-[20px] font-semibold md:text-[24px]">{ev.away}</span><Crest src={ev.awayImg} name={ev.away} size={44} /></div>
      </div>
      {tabs.length > 1 && (
        <nav className="grid border-t border-border" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }} aria-label="Match outcomes">
          {tabs.map((t) => (
            <Link key={t.k} to={`/m/${t.mk!.id}`} aria-current={t.k === mine ? 'page' : undefined}
              className={clsx('flex flex-col items-center gap-0.5 border-r border-border py-3 text-[13px] transition-colors last:border-r-0', t.k === mine ? 'bg-brand-soft text-brand' : 'text-text-2 hover:bg-bg hover:text-text')}>
              <span className="max-w-full truncate px-2">{t.label}</span>
              <span className="num text-[18px] font-bold text-text">{Math.round(priceYesBps(t.mk!) / 100)}%</span>
            </Link>
          ))}
        </nav>
      )}
    </section>
  )
}

export function MarketPage() {
  const { id } = useParams()
  const { address, markets, upsertMarket } = useApp()
  const mid = useMemo(() => { try { return BigInt(id ?? '0') } catch { return 0n } }, [id])
  // Render at once from the market list (no rules text yet); the full market loads behind it.
  const summary = useMemo(() => markets?.find((x) => x.id === mid) ?? null, [markets, mid])
  const hasSummary = summary !== null
  const [full, setFull] = useState<Market | null>(null)
  const m = full && full.id === mid ? full : summary
  const [trades, setTrades] = useState<TradeEvent[]>([])
  const [opening, setOpening] = useState<number | null>(null)
  const [settlement, setSettlement] = useState<Settlement | null>(null)
  const [position, setPosition] = useState<Position>({ yes: 0n, no: 0n })
  const [err, setErr] = useState<string | null>(null)

  const loadMarket = useCallback(async () => {
    try {
      const [mk, pos] = await Promise.all([
        fetchMarket(mid),
        address ? callboard().position({ id: mid, user: address }).then((t) => t.result) : Promise.resolve(null),
      ])
      setFull(mk); setErr(null); upsertMarket(mk)
      if (pos) setPosition(pos)
    } catch {
      if (!hasSummary) setErr('This market could not be loaded. It may not exist.')
    }
  }, [mid, address, hasSummary, upsertMarket])

  const createdAt = m ? Number(m.created_at) : 0
  const loadHistory = useCallback(async () => {
    if (!createdAt) return
    try {
      const h = await fetchHistory(mid, createdAt)
      setTrades(h.trades); setOpening(h.openingBps); setSettlement(h.settlement)
    } catch (e) {
      console.warn('trade history unavailable', e)
    }
  }, [mid, createdAt])

  // After the user's own action: the RPC indexes the new event a few seconds after the
  // transaction confirms, so check history again shortly after.
  const load = useCallback(() => {
    loadMarket(); loadHistory()
    for (const ms of [4_000, 10_000]) setTimeout(() => { loadMarket(); loadHistory() }, ms)
  }, [loadMarket, loadHistory])

  useEffect(() => {
    loadMarket()
    const t = setInterval(() => { if (!document.hidden) loadMarket() }, 15_000)
    return () => clearInterval(t)
  }, [loadMarket])
  useEffect(() => {
    loadHistory()
    const t = setInterval(() => { if (!document.hidden) loadHistory() }, 30_000)
    return () => clearInterval(t)
  }, [loadHistory])

  if (err) return <p className="mx-auto max-w-[1200px] md:px-6 px-4 py-10 text-no">{err} <Link className="underline" to="/">Back to markets</Link></p>
  if (!m) return <div className="mx-auto max-w-[1200px] md:px-6 px-4 py-10"><div className="h-64 animate-pulse rounded-xl border border-border bg-card" /></div>

  const p = priceYesBps(m)
  const outcome = outcomeOf(m)
  return (
    <div className="mx-auto grid max-w-[1200px] md:px-6 gap-6 px-4 py-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        {m.group && <MatchHeader m={m} />}
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            <span className="font-medium text-text-2">{categoryOf(m)}</span>
            <span>Closes {dateTime(m.close_time)}</span>
            {!outcome && <span>({timeLeft(m.close_time)})</span>}
          </div>
          <div className="flex items-start justify-between gap-4">
            <h1 className="display text-[26px] md:text-[34px]">{m.question}</h1>
            <ShareButton title={m.question} path={`/m/${m.id}`} className="shrink-0 border border-border bg-surface text-text hover:bg-elevated" />
          </div>
        </div>
        <section aria-label="Outcomes" className="rounded-xl border border-border bg-surface p-4">
          <div className="grid grid-cols-2 gap-3">
            {([true, false] as const).map((yes) => {
              const pct = yes ? cents(p) : 100 - cents(p)
              const won = outcome === (yes ? 'Yes' : 'No')
              return (
                <div key={String(yes)} className={clsx('rounded-lg px-4 py-3', yes ? 'bg-yes-soft' : 'bg-no-soft')}>
                  <p className={clsx('flex items-center gap-2 text-[13px] font-semibold', yes ? 'text-yes' : 'text-no')}>
                    {yes ? 'YES' : 'NO'}{won && <span className="rounded bg-surface px-1.5 text-[11px]">Won</span>}
                  </p>
                  <p className="num mt-1 text-[28px] font-bold leading-none md:text-[32px]">{pct}%<span className="ml-1.5 text-[13px] font-medium text-text-2">chance</span></p>
                  <p className="num mt-1.5 text-[13px] text-text-2">{pct}¢ per share</p>
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-[12px] text-text-2">Prices are in tUSD cents. A share pays 1 tUSD if its outcome happens and nothing if it doesn’t, so the price is the market’s probability.</p>
          <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-border pt-3 text-[13px]">
            <div><dt className="text-text-2">Volume</dt><dd className="num font-semibold">{tusd(m.volume, 0)} tUSD</dd></div>
            <div><dt className="text-text-2">Trades</dt><dd className="num font-semibold">{m.trades}</dd></div>
            <div><dt className="text-text-2">Liquidity</dt><dd className="num font-semibold">{tusd(m.collateral, 0)} tUSD</dd></div>
          </dl>
        </section>
        <EstimatePanel m={m} />
        <OracleStrip m={m} settlement={settlement} />
        <div className="rounded-xl border border-border bg-card p-4 "><PriceChart m={m} trades={trades} openingBps={opening} /></div>
        <Resolution m={m} position={position} onDone={load} />
        <section className="rounded-xl border border-border bg-card p-4 ">
          <h2 className="mb-2 font-semibold">Rules</h2>
          {m.rules ? <p className="whitespace-pre-line text-sm leading-relaxed">{humanRules(m.rules)}</p> : <div className="space-y-2" aria-label="Loading rules"><div className="h-3 w-full animate-pulse rounded bg-chalk" /><div className="h-3 w-4/5 animate-pulse rounded bg-chalk" /></div>}
          {m.source && <p className="mt-2 text-sm">Resolution source: <a className="underline" href={m.source} target="_blank" rel="noreferrer">{m.source}</a></p>}
          <p className="mt-2 text-xs text-ink-soft">
            {m.kind.tag === 'Price' ? 'Settles automatically from Reflector with a RedStone cross-check.' : 'Resolved by proposal, dispute window, and council ruling on disputes.'}{' '}
            Market #{String(m.id)} on <a className="underline" href={contractLink(config.callboardId)} target="_blank" rel="noreferrer">contract {shortAddr(config.callboardId)}</a>.
          </p>
        </section>
        <section className="rounded-xl border border-border bg-card p-4 ">
          <h2 className="mb-2 font-semibold">Activity</h2>
          {trades.length === 0 ? <p className="text-sm text-ink-soft">No trades yet. Be the first to make a call.</p> : (
            <ul className="divide-y divide-line text-sm">
              <AnimatePresence initial={false}>
                {[...trades].reverse().slice(0, 25).map((t) => (
                  <motion.li key={t.txHash + t.shares} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
                    <span className="min-w-0">
                      <span className="font-medium">{shortAddr(t.trader)}</span>{' '}
                      {t.buy ? 'bought' : 'sold'}{' '}
                      <span className={t.yes ? 'font-semibold text-yes' : 'font-semibold text-no'}>{tusd(t.shares, 0)} {t.yes ? 'Yes' : 'No'}</span>{' '}
                      for {tusd(t.amount)} tUSD
                    </span>
                    <a className="text-xs text-ink-soft underline" href={txLink(t.txHash)} target="_blank" rel="noreferrer">{new Date(t.time).toLocaleTimeString()}</a>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </section>
      </div>
      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <TradePanel m={m} position={position} onDone={load} />
        {(position.yes > 0n || position.no > 0n) && (
          <div className="rounded-xl border border-border bg-card p-4 text-sm ">
            <h2 className="mb-1 font-semibold">Your position</h2>
            {position.yes > 0n && <p><span className="num font-semibold text-yes">{tusd(position.yes)}</span> Yes shares</p>}
            {position.no > 0n && <p><span className="num font-semibold text-no">{tusd(position.no)}</span> No shares</p>}
          </div>
        )}
        <div className="rounded-xl border border-border bg-surface p-4 text-sm text-text">
          <h2 className="mb-1 font-semibold">Market creator</h2>
          <p>{shortAddr(m.creator)}</p>
          <p className="mt-2 text-text-2">Has earned <span className="num font-semibold text-text">{tusd(m.creator_fees)} tUSD</span> from trades on this market.</p>
          <div className="mt-3 flex items-center gap-3">
            {address === m.creator && <ShareButton title={m.question} path={`/m/${m.id}`} className="bg-brand text-white" />}
            <Link to="/create" className="font-medium text-brand hover:underline">Open your own market</Link>
          </div>
          {address === m.creator && <p className="mt-2 text-xs text-text-2">This is your market. Share it: every trade earns you 1%.</p>}
        </div>
      </aside>
    </div>
  )
}
