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
import { cents, dateTime, shortAddr, timeLeft, tusd } from '../lib/format'
import { SplitFlap } from '../components/SplitFlap'
import { TradePanel } from '../components/TradePanel'
import { ShareButton } from '../components/ShareButton'
import { categoryOf, CATEGORY_COLOR } from '../lib/categories'
import { Crest } from '../components/MatchCard'
import { LEAGUES, groupEvents, outcomeKind } from '../lib/groups'

type Position = { yes: bigint; no: bigint }

function hashOf(sent: { sendTransactionResponse?: { hash: string } }) {
  return sent.sendTransactionResponse?.hash
}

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
          <defs>
            <linearGradient id="yesFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1f9d55" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#1f9d55" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" tick={{ fontSize: 11, fill: '#4a5875' }}
            tickFormatter={(v) => {
              const short = now - Number(m.created_at) * 1000 < 2 * 86400_000
              return short
                ? new Date(v).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                : new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            }} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#4a5875' }} tickFormatter={(v) => `${v}%`} />
          <Tooltip formatter={(v) => [`${Number(v).toFixed(1)}%`, 'Yes']} labelFormatter={(v) => new Date(v as number).toLocaleString()} />
          <Area type="stepAfter" dataKey="p" stroke="#1f9d55" strokeWidth={2} fill="url(#yesFill)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

function Resolution({ m, position, onDone }: { m: Market; position: Position; onDone: () => void }) {
  const { run, busy, wallet, now } = useApp()
  const closed = Number(m.close_time) * 1000 <= now
  const outcome = outcomeOf(m)
  const [cfg, setCfg] = useState<{ bond: bigint; window: bigint } | null>(null)
  useEffect(() => { callboard().get_config().then((t) => setCfg({ bond: t.result.bond, window: t.result.dispute_window })).catch(() => {}) }, [])
  if (!closed && !outcome) return null

  const act = (label: string, done: string, fn: Parameters<typeof run>[2]) => run(label, done, fn).then(onDone)
  const prop = m.proposal.tag === 'Active' ? m.proposal.values[0] : null
  const windowEnds = prop && cfg ? Number(prop.at + cfg.window) * 1000 : 0
  const hasPosition = position.yes > 0n || position.no > 0n
  const isCreator = wallet?.publicKey === m.creator
  const poolLeft = m.pool_yes > 0n || m.pool_no > 0n

  return (
    <section className="rounded-xl bg-paper p-4 ring-1 ring-line" aria-label="Resolution">
      <h2 className="mb-2 font-semibold">Resolution</h2>
      {outcome ? (
        <p className="text-sm">Resolved <strong className={outcome === 'Yes' ? 'text-yes' : outcome === 'No' ? 'text-no' : ''}>{outcome}</strong>.{' '}
          {outcome === 'Invalid' ? 'Every share pays 0.50 tUSD.' : `Each ${outcome} share pays 1 tUSD.`}</p>
      ) : m.kind.tag === 'Price' ? (
        <>
          <p className="text-sm text-ink-soft">Trading is closed. Anyone can settle this market: the contract reads Reflector’s price for the close time, checks it against RedStone, and refuses if either is stale or they disagree by more than 1%.</p>
          <button disabled={!!busy} onClick={() => act('Settling from oracles', 'Market settled from oracle prices.', async (w) => {
            const sent = await (await callboard(w).settle_price({ id: m.id })).signAndSend()
            return { result: sent.result, hash: hashOf(sent) }
          })} className="mt-3 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:opacity-50">Settle now</button>
        </>
      ) : m.status.tag === 'Open' ? (
        <>
          <p className="text-sm text-ink-soft">Trading is closed. Propose the result with a {cfg ? tusd(cfg.bond, 0) : '…'} tUSD bond. If nobody disputes it within {cfg ? Number(cfg.window) / 3600 : '…'}h, it becomes final and you get the bond back.</p>
          <div className="mt-3 flex gap-2">
            {(['Yes', 'No', 'Invalid'] as const).map((o) => (
              <button key={o} disabled={!!busy} onClick={() => act('Proposing result', `Proposed ${o}.`, async (w) => {
                const sent = await (await callboard(w).propose({ proposer: w.publicKey, id: m.id, outcome: { tag: o, values: undefined } })).signAndSend()
                return { result: sent.result, hash: hashOf(sent) }
              })} className="rounded-md px-3 py-1.5 text-sm font-semibold ring-1 ring-line hover:bg-chalk disabled:opacity-50">Propose {o}</button>
            ))}
          </div>
        </>
      ) : m.status.tag === 'Proposed' && prop ? (
        <>
          <p className="text-sm">Proposed <strong>{prop.outcome.tag}</strong> by {shortAddr(prop.proposer)}. {now < windowEnds ? `Dispute window ends ${new Date(windowEnds).toLocaleTimeString()}.` : 'Dispute window is over.'}</p>
          <div className="mt-3 flex gap-2">
            {now < windowEnds ? (
              <button disabled={!!busy} onClick={() => act('Disputing', 'Dispute filed. The council will rule.', async (w) => {
                const sent = await (await callboard(w).dispute({ disputer: w.publicKey, id: m.id })).signAndSend()
                return { result: sent.result, hash: hashOf(sent) }
              })} className="rounded-md px-3 py-1.5 text-sm font-semibold text-no ring-1 ring-no/40 disabled:opacity-50">Dispute with a {cfg ? tusd(cfg.bond, 0) : ''} tUSD bond</button>
            ) : (
              <button disabled={!!busy} onClick={() => act('Finalizing', 'Result is final.', async (w) => {
                const sent = await (await callboard(w).finalize({ id: m.id })).signAndSend()
                return { result: sent.result, hash: hashOf(sent) }
              })} className="rounded-md bg-ink px-3 py-1.5 text-sm font-semibold text-paper disabled:opacity-50">Finalize result</button>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-ink-soft">Disputed. The council (the Callboard admin key in this testnet version) will rule; the side that was right takes both bonds.</p>
      )}
      {outcome && (hasPosition || (isCreator && poolLeft)) && (
        <div className="mt-3 flex gap-2">
          {isCreator && poolLeft && (
            <button disabled={!!busy} onClick={() => act('Collecting pool shares', 'Pool shares moved to your position.', async (w) => {
              const sent = await (await callboard(w).claim_pool({ id: m.id })).signAndSend()
              return { result: sent.result, hash: hashOf(sent) }
            })} className="rounded-md px-3 py-1.5 text-sm font-semibold ring-1 ring-line disabled:opacity-50">Collect pool shares</button>
          )}
          {hasPosition && (
            <button disabled={!!busy} onClick={() => act('Redeeming', 'Winnings sent to your wallet.', async (w) => {
              const sent = await (await callboard(w).redeem({ user: w.publicKey, id: m.id })).signAndSend()
              return { result: sent.result, hash: hashOf(sent) }
            })} className="rounded-md bg-yes px-3 py-1.5 text-sm font-semibold text-paper disabled:opacity-50">Redeem</button>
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
    <section aria-label="Oracle prices" className="grid gap-3 rounded-2xl bg-board p-4 text-paper sm:grid-cols-3">
      <div><p className="text-xs text-paper/60">Resolves YES if {feed} is {side}</p><p className="num text-2xl font-bold text-amber">{fmt(strike)}</p></div>
      {settlement && settlement.via === 'oracle' ? (
        <>
          <div><p className="text-xs text-paper/60">Reflector at close</p><p className="num text-2xl font-bold">{fmt(settlement.price)}</p></div>
          <div><p className="text-xs text-paper/60">RedStone cross-check</p><p className="num text-2xl font-bold">{settlement.checkPrice ? fmt(settlement.checkPrice) : 'No fresh reading'}</p></div>
        </>
      ) : (
        <div className="sm:col-span-2">
          <p className="text-xs text-paper/60">{feed} now on Reflector</p>
          <p className="num text-2xl font-bold">{live ? fmt(live.price) : '…'}
            {live && <span className={`ml-2 text-sm font-semibold ${(spec.above ? live.price > strike : live.price < strike) ? 'text-yes' : 'text-no'}`}>{(spec.above ? live.price > strike : live.price < strike) ? 'YES if it closed now' : 'NO if it closed now'}</span>}
          </p>
          {live && <p className="text-xs text-paper/50">Updated {new Date(live.time).toLocaleTimeString()}</p>}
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
    <section className="overflow-hidden rounded-2xl text-paper shadow-lg" style={{ background: `linear-gradient(135deg, ${league?.color ?? '#2f6bff'}, #171a45)` }}>
      <div className="flex items-center justify-between px-5 pt-4 text-xs text-paper/80">
        <span className="font-semibold">{league?.name ?? ev.league}</span>
        <span>Kick-off {new Date(ev.kickoff * 1000).toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-5">
        <div className="flex items-center gap-3"><Crest src={ev.homeImg} name={ev.home} size={52} /><span className="display text-2xl md:text-3xl">{ev.home}</span></div>
        <span className="text-sm text-paper/70">vs</span>
        <div className="flex items-center justify-end gap-3"><span className="display text-right text-2xl md:text-3xl">{ev.away}</span><Crest src={ev.awayImg} name={ev.away} size={52} /></div>
      </div>
      {tabs.length > 1 && (
        <nav className="grid border-t border-paper/15" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }} aria-label="Match outcomes">
          {tabs.map((t) => (
            <Link key={t.k} to={`/m/${t.mk!.id}`} aria-current={t.k === mine ? 'page' : undefined}
              className={clsx('flex flex-col items-center py-3 text-sm', t.k === mine ? 'bg-paper/15 font-semibold' : 'text-paper/75 hover:bg-paper/10')}>
              <span className="truncate">{t.label}</span>
              <span className="num text-lg font-bold">{Math.round(priceYesBps(t.mk!) / 100)}%</span>
            </Link>
          ))}
        </nav>
      )}
    </section>
  )
}

export function MarketPage() {
  const { id } = useParams()
  const { wallet } = useApp()
  const [m, setM] = useState<Market | null>(null)
  const [trades, setTrades] = useState<TradeEvent[]>([])
  const [opening, setOpening] = useState<number | null>(null)
  const [settlement, setSettlement] = useState<Settlement | null>(null)
  const [position, setPosition] = useState<Position>({ yes: 0n, no: 0n })
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const mid = BigInt(id ?? '0')
      const mk = await fetchMarket(mid)
      setM(mk); setErr(null)
      fetchHistory(mid, Number(mk.created_at)).then((h) => { setTrades(h.trades); setOpening(h.openingBps); setSettlement(h.settlement) }).catch((e) => console.warn('trade history unavailable', e))
      if (wallet) setPosition((await callboard().position({ id: mid, user: wallet.publicKey })).result)
    } catch {
      setErr('This market could not be loaded. It may not exist.')
    }
  }, [id, wallet])

  useEffect(() => { load(); const t = setInterval(load, 10_000); return () => clearInterval(t) }, [load])

  if (err) return <p className="mx-auto max-w-6xl px-4 py-10 text-no">{err} <Link className="underline" to="/">Back to markets</Link></p>
  if (!m) return <div className="mx-auto max-w-6xl px-4 py-10"><div className="h-64 animate-pulse rounded-xl bg-paper" /></div>

  const p = priceYesBps(m)
  const outcome = outcomeOf(m)
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        {m.group && <MatchHeader m={m} />}
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            <span className="rounded-full px-2 py-0.5 font-semibold text-paper" style={{ background: CATEGORY_COLOR[categoryOf(m)] ?? '#12153a' }}>{categoryOf(m)}</span>
            <span>Closes {dateTime(m.close_time)}</span>
            {!outcome && <span>({timeLeft(m.close_time)})</span>}
          </div>
          <div className="flex items-start justify-between gap-4">
            <h1 className="display text-3xl md:text-4xl">{m.question}</h1>
            <ShareButton title={m.question} path={`/m/${m.id}`} className="shrink-0 bg-paper text-ink ring-1 ring-line hover:bg-chalk" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-3">
            <SplitFlap value={cents(p)} size="lg" />
            <span className="text-sm text-ink-soft">chance of yes</span>
          </div>
          <dl className="flex gap-6 text-sm">
            <div><dt className="text-ink-soft">Traded</dt><dd className="num font-semibold">{tusd(m.volume, 0)} tUSD</dd></div>
            <div><dt className="text-ink-soft">Trades</dt><dd className="num font-semibold">{m.trades}</dd></div>
            <div><dt className="text-ink-soft">Liquidity</dt><dd className="num font-semibold">{tusd(m.collateral, 0)} tUSD</dd></div>
          </dl>
        </div>
        <OracleStrip m={m} settlement={settlement} />
        <div className="rounded-xl bg-paper p-4 ring-1 ring-line"><PriceChart m={m} trades={trades} openingBps={opening} /></div>
        <Resolution m={m} position={position} onDone={load} />
        <section className="rounded-xl bg-paper p-4 ring-1 ring-line">
          <h2 className="mb-2 font-semibold">Rules</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed">{m.rules}</p>
          {m.source && <p className="mt-2 text-sm">Resolution source: <a className="underline" href={m.source} target="_blank" rel="noreferrer">{m.source}</a></p>}
          <p className="mt-2 text-xs text-ink-soft">
            {m.kind.tag === 'Price' ? 'Settles automatically from Reflector with a RedStone cross-check.' : 'Resolved by proposal, dispute window, and council ruling on disputes.'}{' '}
            Market #{String(m.id)} on <a className="underline" href={contractLink(config.callboardId)} target="_blank" rel="noreferrer">contract {shortAddr(config.callboardId)}</a>.
          </p>
        </section>
        <section className="rounded-xl bg-paper p-4 ring-1 ring-line">
          <h2 className="mb-2 font-semibold">Activity</h2>
          {trades.length === 0 ? <p className="text-sm text-ink-soft">No trades yet. Be the first to make a call.</p> : (
            <ul className="divide-y divide-line text-sm">
              <AnimatePresence initial={false}>
                {[...trades].reverse().slice(0, 25).map((t) => (
                  <motion.li key={t.txHash + t.shares} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="flex items-center justify-between py-2">
                    <span>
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
          <div className="rounded-xl bg-paper p-4 text-sm ring-1 ring-line">
            <h2 className="mb-1 font-semibold">Your position</h2>
            {position.yes > 0n && <p><span className="num font-semibold text-yes">{tusd(position.yes)}</span> Yes shares</p>}
            {position.no > 0n && <p><span className="num font-semibold text-no">{tusd(position.no)}</span> No shares</p>}
          </div>
        )}
        <div className="rounded-xl bg-board p-4 text-sm text-paper">
          <h2 className="mb-1 font-semibold text-amber">Market creator</h2>
          <p>{shortAddr(m.creator)}</p>
          <p className="mt-2 text-paper/70">Has earned <span className="num font-semibold text-amber">{tusd(m.creator_fees)} tUSD</span> from trades on this market.</p>
          <div className="mt-3 flex items-center gap-3">
            {wallet?.publicKey === m.creator && <ShareButton title={m.question} path={`/m/${m.id}`} className="bg-amber text-board" />}
            <Link to="/create" className="underline">Open your own market</Link>
          </div>
          {wallet?.publicKey === m.creator && <p className="mt-2 text-xs text-paper/60">This is your market. Share it: every trade earns you 1%.</p>}
        </div>
      </aside>
    </div>
  )
}
