import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import clsx from 'clsx'
import { useApp } from '../state'
import {
  callboard, contractLink, fetchHistory, fetchMarket, outcomeOf, priceYesBps, txLink,
  type Market, type TradeEvent,
} from '../lib/chain'
import { config } from '../lib/config'
import { cents, dateTime, shortAddr, timeLeft, toUnits, tusd } from '../lib/format'
import { SplitFlap } from '../components/SplitFlap'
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

function TradePanel({ m, position, onDone }: { m: Market; position: Position; onDone: () => void }) {
  const { run, busy, balance, now } = useApp()
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [yes, setYes] = useState(true)
  const [amount, setAmount] = useState('25')
  const [quote, setQuote] = useState<{ out: bigint; after: number } | null>(null)
  const open = m.resolution.tag === 'Pending' && m.status.tag === 'Open' && Number(m.close_time) * 1000 > now
  const p = priceYesBps(m)
  const held = yes ? position.yes : position.no

  useEffect(() => {
    let alive = true
    const units = (() => { try { return toUnits(amount) } catch { return 0n } })()
    if (units <= 0n) { setQuote(null); return }
    const t = setTimeout(async () => {
      try {
        const cb = callboard()
        const r = side === 'buy'
          ? (await cb.quote_buy({ id: m.id, yes, amount: units })).result
          : (await cb.quote_sell({ id: m.id, yes, shares: units })).result
        if (alive) setQuote({ out: r[0], after: Number(r[1]) })
      } catch { if (alive) setQuote(null) }
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [amount, side, yes, m.id, m.pool_yes, m.pool_no])

  const submit = async () => {
    const units = toUnits(amount)
    if (!quote) return
    const minOut = (quote.out * 98n) / 100n // 2% slippage allowance
    if (side === 'buy') {
      await run('Placing your order', `Bought ${tusd(quote.out)} ${yes ? 'Yes' : 'No'} shares.`, async (w) => {
        const sent = await (await callboard(w).buy({ trader: w.publicKey, id: m.id, yes, amount: units, min_shares: minOut })).signAndSend()
        return { result: sent.result, hash: hashOf(sent) }
      })
    } else {
      await run('Selling your shares', `Sold for ${tusd(quote.out)} tUSD.`, async (w) => {
        const sent = await (await callboard(w).sell({ trader: w.publicKey, id: m.id, yes, shares: units, min_out: minOut })).signAndSend()
        return { result: sent.result, hash: hashOf(sent) }
      })
    }
    onDone()
  }

  if (!open) return null
  const avg = side === 'buy' && quote && quote.out > 0n ? Number(toUnits(amount)) / Number(quote.out) : null
  return (
    <div className="rounded-xl bg-paper p-4 ring-1 ring-line">
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-chalk p-1" role="tablist" aria-label="Buy or sell">
        {(['buy', 'sell'] as const).map((s) => (
          <button key={s} role="tab" aria-selected={side === s} onClick={() => setSide(s)}
            className={clsx('rounded-md py-1.5 text-sm font-semibold capitalize', side === s ? 'bg-paper shadow-sm' : 'text-ink-soft')}>{s}</button>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button onClick={() => setYes(true)} aria-pressed={yes}
          className={clsx('rounded-lg py-3 text-sm font-semibold ring-1 transition-colors', yes ? 'bg-yes text-paper ring-yes' : 'bg-yes-soft text-yes ring-transparent')}>
          Yes {cents(p)}¢
        </button>
        <button onClick={() => setYes(false)} aria-pressed={!yes}
          className={clsx('rounded-lg py-3 text-sm font-semibold ring-1 transition-colors', !yes ? 'bg-no text-paper ring-no' : 'bg-no-soft text-no ring-transparent')}>
          No {100 - cents(p)}¢
        </button>
      </div>
      <label className="block text-sm font-medium" htmlFor="amt">{side === 'buy' ? 'Amount (tUSD)' : 'Shares to sell'}</label>
      <div className="mt-1 flex gap-2">
        <input id="amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
          className="num w-full rounded-md bg-chalk px-3 py-2 text-lg font-semibold ring-1 ring-line" />
        {side === 'buy'
          ? [10, 50, 100].map((v) => <button key={v} onClick={() => setAmount(String(v))} className="rounded-md px-2 text-sm text-ink-soft ring-1 ring-line hover:text-ink">{v}</button>)
          : <button onClick={() => setAmount((Number(held) / 1e7).toFixed(2))} className="rounded-md px-2 text-sm text-ink-soft ring-1 ring-line hover:text-ink">Max</button>}
      </div>
      <dl className="mt-4 space-y-1 text-sm">
        {side === 'buy' ? (
          <>
            <div className="flex justify-between"><dt className="text-ink-soft">Shares you get</dt><dd className="num font-semibold">{quote ? tusd(quote.out) : '–'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Average price</dt><dd className="num">{avg ? `${(avg * 100).toFixed(1)}¢` : '–'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Payout if {yes ? 'Yes' : 'No'}</dt><dd className="num font-semibold text-yes">{quote ? `${tusd(quote.out)} tUSD` : '–'}</dd></div>
          </>
        ) : (
          <>
            <div className="flex justify-between"><dt className="text-ink-soft">You hold</dt><dd className="num">{tusd(held)} {yes ? 'Yes' : 'No'}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">You receive</dt><dd className="num font-semibold">{quote ? `${tusd(quote.out)} tUSD` : '–'}</dd></div>
          </>
        )}
        <div className="flex justify-between"><dt className="text-ink-soft">Yes price after</dt><dd className="num">{quote ? `${cents(quote.after)}¢` : '–'}</dd></div>
        <div className="flex justify-between text-xs text-ink-soft"><dt>Fee</dt><dd>2%, half goes to the creator</dd></div>
      </dl>
      <button onClick={submit} disabled={!!busy || !quote || quote.out <= 0n}
        className={clsx('mt-4 w-full rounded-lg py-3 text-sm font-semibold text-paper disabled:opacity-50', yes ? 'bg-yes' : 'bg-no')}>
        {side === 'buy' ? `Buy ${yes ? 'Yes' : 'No'}` : `Sell ${yes ? 'Yes' : 'No'}`}
      </button>
      {balance !== null && side === 'buy' && <p className="mt-2 text-center text-xs text-ink-soft">Balance: {tusd(balance)} tUSD</p>}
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
  const [position, setPosition] = useState<Position>({ yes: 0n, no: 0n })
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const mid = BigInt(id ?? '0')
      const mk = await fetchMarket(mid)
      setM(mk); setErr(null)
      fetchHistory(mid, Number(mk.created_at)).then((h) => { setTrades(h.trades); setOpening(h.openingBps) }).catch((e) => console.warn('trade history unavailable', e))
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
          <h1 className="display text-3xl md:text-4xl">{m.question}</h1>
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
          <Link to="/create" className="mt-3 inline-block underline">Open your own market</Link>
        </div>
      </aside>
    </div>
  )
}
