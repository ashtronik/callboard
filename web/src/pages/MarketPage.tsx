import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { useApp } from '../state'
import {
  callboard, contractLink, fetchHistory, fetchMarket, oraclePrice, outcomeOf, priceYesBps, txLink, type Settlement,
  type Market, type TradeEvent,
} from '../lib/chain'
import deployment from '../../../deployments/testnet.json'
import { config } from '../lib/config'
import { cents, dateTime, humanRules, shortAddr, sourceLink, timeLeft, tusd, tusdDown } from '../lib/format'
import { clockTime } from '../lib/heldWords'
import { changeOf } from '../lib/portfolio'
import { positionOf, valueOf } from '../lib/recent'
import { EstimatePanel } from '../components/EstimatePanel'
import { CantRead } from '../components/Fresh'
import { Change } from '../components/HeldCard'
import { Missing } from '../components/Missing'
import { buttonPrimary, buttonSmall, Container } from '../components/ui'
import { IconWallet } from '../components/icons'
import { TradePanel } from '../components/TradePanel'
import type { ActionArgs, ActionName } from '../lib/actions'
import { ShareButton } from '../components/ShareButton'
import { categoryOf } from '../lib/categories'
import { Crest } from '../components/MatchCard'
import { useWide } from '../lib/useWide'
import { LEAGUES, displayQuestion, groupEvents, outcomeKind } from '../lib/groups'

type Position = { yes: bigint; no: bigint }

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
  // A lost side pays nothing, so there is nothing to redeem.
  const pays = outcome ? valueOf(positionOf(m, position, [])) : 0n
  const isCreator = address === m.creator
  const poolLeft = m.pool_yes > 0n || m.pool_no > 0n

  return (
    <section className="rounded-xl border border-border bg-card p-5 md:p-4" aria-label="Resolution">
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
          <p className="text-sm text-ink-soft">Trading is closed. Propose the result with a {cfg ? tusd(cfg.bond, 0) : '–'} tUSD bond. If nobody disputes it within {cfg ? Number(cfg.window) / 3600 : '–'}h, it becomes final and you get the bond back.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(['Yes', 'No', 'Invalid'] as const).map((o) => (
              <button key={o} disabled={!!busy} onClick={() => act('Proposing result', `Proposed ${o}.`, 'propose', { id: m.id, outcome: o })} className={buttonSmall}>Propose {o}</button>
            ))}
          </div>
        </>
      ) : m.status.tag === 'Proposed' && prop ? (
        <>
          <p className="text-sm">Proposed <strong>{prop.outcome.tag}</strong> by {prop.proposer === address ? 'you' : prop.proposer === deployment.admin ? 'Callboard' : shortAddr(prop.proposer)}. {now < windowEnds ? `It can be disputed until ${clockTime(windowEnds / 1000, now)}.` : 'The time to dispute it is over.'}</p>
          <div className="mt-3 flex gap-2">
            {now < windowEnds ? (
              <button disabled={!!busy} onClick={() => act('Disputing', 'Dispute filed. The council will rule.', 'dispute', { id: m.id })} className={`${buttonSmall} text-no`}>{cfg ? `Dispute with a ${tusd(cfg.bond, 0)} tUSD bond` : 'Dispute'}</button>
            ) : (
              <button disabled={!!busy} onClick={() => act('Finalizing', 'Result is final.', 'finalize', { id: m.id })} className={buttonPrimary}>Finalize result</button>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-ink-soft">Disputed. The council (the Callboard admin key in this testnet version) will rule; the side that was right takes both bonds.</p>
      )}
      {outcome && (pays > 0n || (isCreator && poolLeft)) && (
        <div className="mt-3 flex gap-2">
          {isCreator && poolLeft && (
            <button disabled={!!busy} onClick={() => act('Collecting pool shares', 'Pool shares moved to your position.', 'claim_pool', { id: m.id })} className={buttonSmall}>Collect pool shares</button>
          )}
          {pays > 0n && (
            <button disabled={!!busy} onClick={() => act('Redeeming', 'Winnings sent to your wallet.', 'redeem', { id: m.id })} className={buttonPrimary}>Redeem {tusdDown(pays)} tUSD</button>
          )}
        </div>
      )}
    </section>
  )
}

function OracleStrip({ m, settlement }: { m: Market; settlement: Settlement | null }) {
  const { now } = useApp()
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
  const open = Number(m.close_time) * 1000 > now
  const strike = Number(spec.strike) / 1e14
  const fmt = (v: number) => `$${v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 4 : 2 })}`
  const side = spec.above ? 'above' : 'below'
  return (
    <section aria-label="Oracle prices" className="grid gap-3 rounded-xl border border-border bg-surface p-5 text-text sm:grid-cols-3 md:p-4">
      <div><p className="text-xs text-text-2">Resolves YES if {feed} is {side}</p><p className="num text-2xl font-bold">{fmt(strike)}</p></div>
      {settlement && settlement.via === 'oracle' ? (
        <>
          <div><p className="text-xs text-text-2">Reflector at close</p><p className="num text-2xl font-bold">{fmt(settlement.price)}</p></div>
          <div><p className="text-xs text-text-2">RedStone cross-check</p><p className="num text-2xl font-bold">{settlement.checkPrice ? fmt(settlement.checkPrice) : 'No fresh reading'}</p></div>
        </>
      ) : (
        <div className="sm:col-span-2">
          <p className="text-xs text-text-2">{feed} now on Reflector</p>
          <p className="num text-2xl font-bold">{live ? fmt(live.price) : '–'}
            {live && open && <span className={`ml-2 text-sm font-semibold ${(spec.above ? live.price > strike : live.price < strike) ? 'text-yes' : 'text-no'}`}>{(spec.above ? live.price > strike : live.price < strike) ? 'YES if it closed now' : 'NO if it closed now'}</span>}
          </p>
          {live && <p className="text-xs text-text-2">Updated {clockTime(live.time / 1000, now)}</p>}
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
    { k: 'home', label: ev.home, mk: ev.homeMkt },
    { k: 'draw', label: 'Draw', mk: ev.drawMkt },
    { k: 'away', label: ev.away, mk: ev.awayMkt },
  ].filter((t) => t.mk)
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 pt-4 text-[12px] text-text-2">
        <span className="font-medium">{league?.name ?? ev.league}</span>
        <span>Kick-off {new Date(ev.kickoff * 1000).toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <div className="grid items-center gap-3 px-5 py-5 md:grid-cols-[1fr_auto_1fr]">
        <div className="flex min-w-0 items-center gap-3"><Crest src={ev.homeImg} name={ev.home} size={44} /><span className="min-w-0 break-words text-[18px] font-semibold leading-tight md:text-[24px]">{ev.home}</span></div>
        <span className="hidden text-[13px] text-muted md:block">v</span>
        <div className="flex min-w-0 items-center gap-3 md:flex-row-reverse md:text-right"><Crest src={ev.awayImg} name={ev.away} size={44} /><span className="min-w-0 break-words text-[18px] font-semibold leading-tight md:text-[24px]">{ev.away}</span></div>
      </div>
      {tabs.length > 1 && (
        <nav className="grid border-t border-border" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} aria-label="Match outcomes">
          {tabs.map((t) => (
            <Link key={t.k} to={`/m/${t.mk!.id}`} aria-current={t.k === mine ? 'page' : undefined}
              className={clsx('flex flex-col items-center justify-between gap-0.5 border-r border-border py-3 text-[13px] transition-colors last:border-r-0', t.k === mine ? 'bg-brand-soft text-brand' : 'text-text-2 hover:bg-bg hover:text-text')}>
              <span className="max-w-full break-words px-1 text-center leading-tight">{t.label}</span>
              <span className="num text-[18px] font-bold text-text">{Math.round(priceYesBps(t.mk!) / 100)}%</span>
            </Link>
          ))}
        </nav>
      )}
    </section>
  )
}

/** What you own in this market, what it is worth, and what it pays. `trades`: your own that Stellar still keeps. */
function PositionCard({ m, position, trades, onSell }: { m: Market; position: Position; trades: TradeEvent[]; onSell: (yes: boolean) => void }) {
  const { now } = useApp()
  const o = outcomeOf(m)
  const open = !o && m.status.tag === 'Open' && Number(m.close_time) * 1000 > now
  const label = (yes: boolean) => {
    if (!m.group) return yes ? 'Yes' : 'No'
    const [, , home, away] = m.group.split('|')
    const k = outcomeKind(m)
    return `${yes ? 'Yes' : 'No'} · ${k === 'home' ? home : k === 'away' ? away : 'Draw'}`
  }
  return (
    <section aria-label="Your position" className="rounded-xl border border-border bg-surface">
      <h2 className="flex items-center gap-2 border-b border-border px-5 py-2.5 text-[13px] font-semibold text-text-2 md:px-4">
        <IconWallet size={15} className="shrink-0 text-brand" />Your position
      </h2>
      <ul className="divide-y divide-border">
        {([true, false] as const).filter((yes) => (yes ? position.yes : position.no) > 0n).map((yes) => {
          const one = positionOf(m, yes ? { yes: position.yes, no: 0n } : { yes: 0n, no: position.no }, trades.filter((t) => t.yes === yes))
          const shares = tusdDown(yes ? position.yes : position.no)
          return (
            <li key={String(yes)} className="flex items-center gap-3 px-5 py-3 md:px-4">
              <span className="min-w-0 flex-1">
                <span className={clsx('inline-block rounded px-1.5 py-0.5 text-[12px] font-bold', yes ? 'bg-yes text-on-yes' : 'bg-no text-on-no')}>{label(yes)}</span>
                <span className="mt-1 flex flex-wrap items-baseline gap-x-2"><span className="num text-[14px] font-semibold">{tusdDown(valueOf(one))} tUSD</span><Change units={changeOf(one)} /></span>
                <span className="num block text-[12.5px] text-text-2">{shares} shares{o ? '' : `, pays ${shares} tUSD if right`}</span>
              </span>
              {open && <button type="button" onClick={() => onSell(yes)} aria-label={`Sell ${label(yes)}`} className="h-9 shrink-0 cursor-pointer rounded-lg bg-brand-strong px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-hover">Sell</button>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const NOTHING: Position = { yes: 0n, no: 0n }

export function MarketPage() {
  const { id = '' } = useParams()
  // Another market starts from nothing.
  return <MarketView key={id} id={id} />
}

function MarketView({ id }: { id: string }) {
  const { address, markets, now, upsertMarket } = useApp()
  const mid = useMemo(() => (/^\d{1,18}$/.test(id) ? BigInt(id) : 0n), [id])
  // Render at once from the market list (no rules text yet); the full market loads behind it.
  const summary = useMemo(() => markets?.find((x) => x.id === mid) ?? null, [markets, mid])
  const [full, setFull] = useState<Market | null>(null)
  const m = full && full.id === mid ? full : summary
  const [trades, setTrades] = useState<TradeEvent[]>([])
  const [history, setHistory] = useState<'loading' | 'ready' | 'down'>('loading')
  const [settlement, setSettlement] = useState<Settlement | null>(null)
  const [got, setGot] = useState<{ who: string; has: Position } | null>(null)
  // Nothing of the last account stays on screen after another one signs in.
  const position = got && got.who === address ? got.has : NOTHING
  const [err, setErr] = useState<'missing' | 'down' | null>(null)
  const [sellReq, setSellReq] = useState<{ yes: boolean; n: number } | null>(null)
  const [params, setParams] = useSearchParams()
  const wide = useWide()

  const loadMarket = useCallback(async () => {
    if (!mid) return setErr('missing')
    try {
      const [mk, pos] = await Promise.all([
        fetchMarket(mid),
        address ? callboard().position({ id: mid, user: address }).then((t) => t.result) : Promise.resolve(null),
      ])
      setFull(mk); setErr(null); upsertMarket(mk)
      if (pos && address) setGot({ who: address, has: pos })
    } catch (e) {
      setErr(/not found$/.test(String((e as Error)?.message)) ? 'missing' : 'down')
    }
  }, [mid, address, upsertMarket])

  const createdAt = m ? Number(m.created_at) : 0
  const loadHistory = useCallback(async () => {
    if (!createdAt) return
    try {
      const h = await fetchHistory(mid, createdAt)
      setTrades(h.trades); setSettlement(h.settlement); setHistory('ready')
    } catch (e) {
      console.warn('trade history unavailable', e)
      setHistory((x) => (x === 'ready' ? x : 'down'))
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

  // "Sell" links from other pages (/m/:id?sell=yes|no) open the sell form once the position has loaded.
  const sellParam = params.get('sell')
  const sellSideHeld = sellParam === 'yes' ? position.yes > 0n : sellParam === 'no' ? position.no > 0n : false
  useEffect(() => {
    if (!sellSideHeld) return
    setSellReq({ yes: sellParam === 'yes', n: Date.now() })
    setParams((p) => { p.delete('sell'); return p }, { replace: true })
    requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>('[data-trade-panel]')].find((e) => e.offsetParent)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sellSideHeld])
  if (!m) {
    return (
      <Container className="py-10">
        {err === 'missing' ? <Missing title="This market does not exist" text="The address may have a typing mistake in it." /> : err === 'down' ? <CantRead what="This market" />
          : <div role="status" aria-label="Loading the market" className="h-64 animate-pulse rounded-xl border border-border bg-card" />}
      </Container>
    )
  }

  const p = priceYesBps(m)
  const closed = Number(m.close_time) * 1000 <= now
  const outcome = outcomeOf(m), link = sourceLink(m.source), mine = trades.filter((t) => t.trader === address)
  const sell = (yes: boolean) => {
    setSellReq({ yes, n: Date.now() })
    ;[...document.querySelectorAll<HTMLElement>('[data-trade-panel]')].find((e) => e.offsetParent)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  return (
    <div className="mx-auto grid max-w-[1200px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        {err === 'down' && <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-[14px] text-text-2">{navigator.onLine ? 'New prices can’t be read right now.' : 'You are offline.'} We keep trying.</p>}
        {m.group && <MatchHeader m={m} />}
        {m.group && !closed && !outcome && <p className="text-[13px] text-text-2">Trades set the price here. Matches at real prices are on the <Link to="/sports" className="font-semibold text-brand hover:underline">Sports page</Link>.</p>}
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            <span className="font-medium text-text-2">{categoryOf(m)}</span>
            <span>{Number(m.close_time) * 1000 > now ? 'Closes' : 'Closed'} {dateTime(m.close_time)}</span>
            {!outcome && Number(m.close_time) * 1000 > now && <span>({timeLeft(m.close_time, now)})</span>}
          </div>
          <div className="flex items-start justify-between gap-4 max-[479px]:flex-col max-[479px]:gap-3">
            <h1 className="display min-w-0 break-words text-[26px] md:text-[34px]">{displayQuestion(m)}</h1>
            <ShareButton title={m.question} path={`/m/${m.id}`} className="shrink-0 border border-border bg-surface text-text hover:bg-elevated" />
          </div>
        </div>
        <section aria-label="Outcomes" className="rounded-xl border border-border bg-surface p-5 md:p-4">
          <div className="grid grid-cols-2 gap-3">
            {([true, false] as const).map((yes) => {
              const pct = yes ? cents(p) : 100 - cents(p)
              const won = outcome === (yes ? 'Yes' : 'No')
              return (
                <div key={String(yes)} className={clsx('rounded-xl px-4 py-3 ring-1 ring-inset', yes ? 'bg-yes-soft ring-yes/35' : 'bg-no-soft ring-no/35')}>
                  <p className={clsx('flex items-center gap-2 text-[13px] font-semibold', yes ? 'text-yes' : 'text-no')}>
                    {yes ? 'Yes' : 'No'}
                  </p>
                  <p className={clsx('fig mt-1 text-[28px] font-bold leading-none md:text-[32px]', yes ? 'text-yes' : 'text-no')}>{outcome ? (outcome === 'Invalid' ? 'Half back' : won ? 'Won' : 'Lost') : <>{pct}%<span className="ml-1.5 text-[13px] font-medium text-text-2">{closed ? 'at close' : 'chance'}</span></>}</p>
                  <p className="num mt-1.5 text-[13px] text-text-2">{outcome ? `Last price ${pct}¢` : `${pct}¢ per share`}</p>
                </div>
              )
            })}
          </div>
          {!closed && !outcome && <p className="mt-3 text-[12px] text-text-2">Prices are in tUSD cents. A share pays 1 tUSD if its outcome happens and nothing if it doesn’t, so the price is the market’s probability.</p>}
          <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-border pt-3 text-[13px]">
            <div><dt className="text-text-2">Volume</dt><dd className="num font-semibold">{tusd(m.volume, 0)} tUSD</dd></div>
            <div><dt className="text-text-2">Trades</dt><dd className="num font-semibold">{m.trades}</dd></div>
            <div><dt className="text-text-2">Liquidity</dt><dd className="num font-semibold">{tusd(m.collateral, 0)} tUSD</dd></div>
          </dl>
        </section>
        {/* On small screens, trading and the position come right after the prices. */}
        {!wide && (
          <div className="space-y-4">
            <TradePanel m={m} position={position} onDone={load} sellRequest={sellReq} />
            {position.yes > 0n || position.no > 0n ? <PositionCard m={m} position={position} trades={mine} onSell={sell} /> : null}
          </div>
        )}
        <EstimatePanel key={String(m.id)} m={m} over={closed || !!outcome} />
        <OracleStrip m={m} settlement={settlement} />
        <Resolution m={m} position={position} onDone={load} />
        <section className="rounded-xl border border-border bg-card p-5 md:p-4">
          <h2 className="mb-2 font-semibold">Rules</h2>
          {m.rules ? <><p className="mb-2 break-words text-[13px] text-text-2">Market text on chain: “{m.question}”</p><p className="whitespace-pre-line break-words text-sm leading-relaxed">{humanRules(m.rules)}</p></> : err ? <p role="status" className="text-sm text-text-2">The rules can’t be read right now. We keep trying.</p> : <div className="space-y-2" role="status" aria-label="Loading rules"><div className="h-3 w-full animate-pulse rounded bg-chalk" /><div className="h-3 w-4/5 animate-pulse rounded bg-chalk" /></div>}
          {m.source && <p className="mt-2 break-words text-sm">Where to check the result: {link ? <a className="underline" href={link} target="_blank" rel="noreferrer nofollow">{m.source}</a> : m.source}</p>}
          <p className="mt-2 text-xs text-ink-soft">
            {m.kind.tag === 'Price' ? 'Settles automatically from Reflector with a RedStone cross-check.' : 'Resolved by proposal, dispute window, and council ruling on disputes.'}{' '}
            Market #{String(m.id)} on <a className="underline" href={contractLink(config.callboardId)} target="_blank" rel="noreferrer">contract {shortAddr(config.callboardId)}</a>.
          </p>
        </section>
        <section className="rounded-xl border border-border bg-card p-5 md:p-4">
          <h2 className="mb-2 font-semibold">Activity</h2>
          {trades.length === 0 ? (history === 'loading' ? <div role="status" aria-label="Loading activity" className="h-10 animate-pulse rounded-lg bg-bg" />
            : <p role="status" className="text-sm text-text-2">{history === 'down' ? 'Trades can’t be read right now. We keep trying.' : m.trades > 0 ? (now / 1000 - createdAt > 7 * 86400 ? 'Trades are kept for 7 days, so there are none left to show.' : 'The latest trade will show here in a moment.') : closed ? 'Nobody traded on this market.' : 'No trades yet. Be the first to make a call.'}</p>) : (
            <ul className="divide-y divide-line text-sm">
              {[...trades].reverse().slice(0, 25).map((t) => (
                <li key={`${t.txHash} ${t.trader} ${t.shares}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
                  <span className="min-w-0">
                    <span className="font-medium">{t.trader === address ? 'You' : shortAddr(t.trader)}</span>{' '}
                    {t.buy ? 'bought' : 'sold'}{' '}
                    <span className={clsx('num font-semibold', t.yes ? 'text-yes' : 'text-no')}>{tusdDown(t.shares)} {t.yes ? 'Yes' : 'No'}</span>{' '}
                    for <span className="num">{tusdDown(t.amount)} tUSD</span>
                  </span>
                  <a className="-my-1 py-1 text-[12.5px] text-text-2 underline hover:text-text" href={txLink(t.txHash)} target="_blank" rel="noreferrer">{clockTime(t.time / 1000, now)}</a>
                </li>
              ))}
              {trades.length < m.trades && now / 1000 - createdAt > 7 * 86400 && <li className="pt-2 text-[12.5px] text-text-2">{m.trades} trades in all. The older ones are no longer kept by Stellar.</li>}
            </ul>
          )}
        </section>
      </div>
      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        {wide && <TradePanel m={m} position={position} onDone={load} sellRequest={sellReq} />}
        {wide && (position.yes > 0n || position.no > 0n) && (
          <PositionCard m={m} position={position} trades={mine} onSell={sell} />
        )}
        <div className="rounded-xl border border-border bg-surface p-5 text-sm text-text md:p-4">
          <h2 className="mb-1 font-semibold">Market creator</h2>
          <p>{address === m.creator ? 'You' : m.creator === deployment.admin ? 'Callboard' : shortAddr(m.creator)}</p>
          <p className="mt-2 text-text-2">Has earned <span className="num font-semibold text-text">{tusd(m.creator_fees)} tUSD</span> from trades on this market.</p>
          <div className="mt-3 flex items-center gap-3">
            {address === m.creator && <ShareButton title={m.question} path={`/m/${m.id}`} className="bg-brand-strong text-white" />}
            <Link to="/create" className="-my-2 py-2 font-medium text-brand hover:underline">Open your own market</Link>
          </div>
          {address === m.creator && <p className="mt-2 text-xs text-text-2">This is your market. Share it: every trade earns you 1%.</p>}
        </div>
      </aside>
    </div>
  )
}
