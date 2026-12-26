// Front page pieces: trending cards and the strip about the person's own account.
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import deployment from '../../../deployments/testnet.json'
import { priceShort } from '../lib/betCard'
import { categoryOf } from '../lib/categories'
import { priceYesBps, type Market } from '../lib/chain'
import { compact, shortAddr, timeLeft, tusdDown } from '../lib/format'
import { crestFor, displayQuestion, outcomeKind } from '../lib/groups'
import { biggestOf, portfolioOf, type Portfolio } from '../lib/portfolio'
import { usePositions, useRecentTrades } from '../lib/recent'
import { rank, share, TO_RANK, type TrackRecord } from '../lib/record'
import { useHeld, useRows } from '../lib/useMatch'
import type { useRecords } from '../lib/useRecords'
import { useApp } from '../state'
import { Change } from './HeldCard'
import { CategoryIcon, IconArrowRight, IconWallet, Trophy } from './icons'
import { RecordDialog } from './RecordDialog'
import { buttonPrimary } from './ui'

const pct = (m: Market) => Math.round(priceYesBps(m) / 100)

export function crestOfMarket(m: Market) {
  if (!m.group) return ''
  const [, , home, away] = m.group.split('|')
  const k = outcomeKind(m)
  return k === 'home' ? m.image || crestFor(home) : k === 'away' ? m.image || crestFor(away) : ''
}

/** The crypto asset a market is about, if any: from the price feed, else from the question. */
export function assetOf(m: Market): string | null {
  if (m.kind.tag === 'Price') return m.kind.values[0].asset
  const q = m.question
  if (/\b(BTC|Bitcoin)\b/i.test(q)) return 'BTC'
  if (/\b(ETH|Ethereum)\b/i.test(q)) return 'ETH'
  if (/\b(XLM|Lumens?)\b/.test(q)) return 'XLM'
  if (/\bUSDC\b/.test(q)) return 'USDC'
  return null
}

/** Yes and No as one plain bar. */
export function SplitBar({ yes, className }: { yes: number; className?: string }) {
  return <span aria-hidden className={clsx('flex h-1.5 gap-0.5 overflow-hidden rounded-full', className)}><i className="bg-yes" style={{ width: `${yes}%` }} /><i className="flex-1 bg-no" /></span>
}

export function TrendCard({ m }: { m: Market }) {
  const { now } = useApp()
  const p = pct(m)
  return (
    <Link to={`/m/${m.id}`} className="lift group flex flex-col rounded-2xl border border-border bg-card p-5 lg:p-4">
      <div className="flex items-center justify-between gap-3">
        <CategoryIcon category={categoryOf(m)} asset={assetOf(m)} size={40} />
        <span className="text-[12px] text-text-2">{timeLeft(m.close_time, now)}</span>
      </div>
      <p className="mb-3 mt-3 break-words text-[15px] font-semibold leading-snug">{displayQuestion(m)}</p>
      <div className="mt-auto flex items-baseline gap-4">
        <span className="fig text-[26px] font-bold leading-none text-yes">{p}%</span>
        <span className="fig text-[26px] font-bold leading-none text-no">{100 - p}%</span>
        <span className="ml-auto text-[12px] text-text-2">Yes · No</span>
      </div>
      <SplitBar yes={p} className="mt-3" />
      <div className="mt-2 flex items-center justify-between gap-2 text-[12px] text-text-2">
        <span>{categoryOf(m)}</span>
        <span className="num text-right">{compact(m.volume)} tUSD traded</span>
      </div>
    </Link>
  )
}

const seeAllClass = 'inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap text-[13px] font-semibold text-brand hover:underline'
/** "See all" link. A '#id' target scrolls to that section on this page; anything else is a route. */
export const seeAll = (to: string, label = 'See all') => to.startsWith('#') ? (
  <a href={to} className={seeAllClass} onClick={(e) => {
    const el = document.getElementById(to.slice(1))
    if (!el) return
    e.preventDefault()
    el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
  }}>{label}<IconArrowRight size={14} /></a>
) : (
  <Link to={to} className={seeAllClass}>{label}<IconArrowRight size={14} /></Link>
)

/* ---------- Account strip ---------- */

export function AccountStrip({ records, down }: ReturnType<typeof useRecords>) {
  const { address } = useApp()
  return (
    <section aria-label="Your account" className="mt-6 grid gap-3 pb-10 lg:grid-cols-3 [&>*]:min-w-0">
      {address ? <Mine key={address} address={address} /> : <SignedOut />}
      <MiniLeaderboard people={records?.people ?? null} down={down} />
    </section>
  )
}

function SignedOut() {
  const { openSignIn, meLoading } = useApp()
  return (
    <>
      <div className="panel-glow flex flex-col justify-between gap-4 rounded-2xl border border-border p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface text-brand"><IconWallet size={20} /></span>
          <div><p className="font-semibold">Start with 1,000 tUSD</p><p className="text-[13px] text-text-2">Sign in and make your first call. Test money only.</p></div>
        </div>
        <button type="button" onClick={openSignIn} disabled={meLoading} className={`${buttonPrimary} w-fit gap-2`}>Sign in <IconArrowRight size={16} /></button>
      </div>
      <NoBets />
    </>
  )
}

const NoBets = () => (
  <div className="flex flex-col justify-center rounded-2xl border border-dashed border-border-hover bg-surface/60 p-5">
    <p className="font-semibold">Your biggest bet</p>
    <p className="mt-1 text-[13px] text-text-2">Your bets show up here with what they are worth and a quick way to sell.</p>
  </div>
)

function Mine({ address }: { address: string }) {
  const { markets } = useApp()
  const { held, down } = useHeld(address)
  const { rows, now } = useRows(held)
  const { rows: positions, down: marketsDown } = usePositions(address, markets, useRecentTrades(markets))
  const p = rows && positions ? portfolioOf(rows, positions, now) : null
  return (
    <>
      <Snapshot p={p} unread={!p && ((down && !rows) || (marketsDown && !positions))} />
      {p ? <BiggestBet p={p} now={now} /> : <NoBets />}
    </>
  )
}

function Snapshot({ p, unread }: { p: Portfolio | null; unread: boolean }) {
  const { balance } = useApp()
  const cell = (name: string, value: ReactNode) => <div className="min-w-0"><dt className="text-text-2">{name}</dt><dd className="num break-words text-[14px] font-semibold">{value}</dd></div>
  return (
    <Link to="/portfolio" className="panel-glow lift group flex flex-col rounded-2xl border border-border p-5">
      <div className="flex items-center justify-between">
        <span className="font-semibold">Your portfolio</span>
        <IconArrowRight size={16} className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
      </div>
      <p className="mt-4 text-[12px] text-text-2">Total value</p>
      <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="fig text-[26px] font-bold leading-tight tracking-[-0.02em] min-[400px]:text-[30px] lg:text-[24px] xl:text-[30px]">{p && balance !== null ? tusdDown(balance + p.worth) : '–'}<span className="ml-1.5 text-[14px] font-medium tracking-normal text-text-2">tUSD</span></p>
        {p && <Change units={p.change} />}
      </div>
      {unread && <p role="status" className="mt-1 text-[13px] text-text-2">Your bets can’t be read right now. We keep trying.</p>}
      {p && p.uncounted > 0 && <p className="mt-1 text-[13px] text-text-2">Not counting {p.uncounted} {p.uncounted === 1 ? 'bet' : 'bets'} without a price right now.</p>}
      <div className="h-3 flex-1" />
      <dl className="grid grid-cols-3 gap-3 border-t border-border-hover/50 pt-3 text-[12px]">
        {cell('Cash', balance === null ? '–' : tusdDown(balance))}
        {cell('In bets', p ? tusdDown(p.worth) : '–')}
        {cell('Open bets', p ? p.running.length + p.markets.length : '–')}
      </dl>
    </Link>
  )
}

function BiggestBet({ p, now }: { p: Portfolio; now: number }) {
  const b = biggestOf(p, now)
  if (!b) return <NoBets />
  return (
    <div className="lift relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card p-5">
      {b.side && <span aria-hidden className={clsx('absolute inset-x-0 top-0 h-1', b.yes ? 'bg-yes' : 'bg-no')} />}
      <p className="flex items-center justify-between gap-2 text-[13px] font-semibold">Your biggest bet{b.side && <span className={clsx('rounded-md px-2 py-0.5 text-[12px] font-bold', b.yes ? 'bg-yes text-on-yes' : 'bg-no text-on-no')}>{b.side}</span>}</p>
      <p className="mt-3 break-words text-[15px] font-semibold leading-snug">{b.to ? <Link to={b.to} className="hover:underline">{b.title}</Link> : b.title}</p>
      {b.shares !== null && <p className="num mt-1 text-[12.5px] text-text-2">{tusdDown(b.shares)} shares{b.price !== null && ` · now ${priceShort(b.price)}`}</p>}
      <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-4">
        <div className="min-w-0">
          <p className="text-[12px] text-text-2">Worth now</p>
          <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3"><span className="fig text-[22px] font-bold leading-tight">{tusdDown(b.worth)}<span className="ml-1.5 text-[13px] font-medium text-text-2">tUSD</span></span><Change units={b.change} /></p>
        </div>
        {b.can ? <Link to={b.can.to} aria-label={`${b.can.text} ${b.title}`} className={buttonPrimary}>{b.can.text}</Link> : <span className="text-[13px] font-medium text-text-2">{b.why}</span>}
      </div>
    </div>
  )
}

function MiniLeaderboard({ people, down }: { people: TrackRecord[] | null; down: boolean }) {
  const { address } = useApp()
  const [who, setWho] = useState<string | null>(null)
  const name = (a: string) => (a === address ? 'You' : a === deployment.admin ? 'Callboard' : shortAddr(a))
  const { ranked, rest } = rank(people ?? []), top = (ranked.length ? ranked : rest).slice(0, 3)
  const shown = people?.find((p) => p.who === who)
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{people && !ranked.length ? 'Leaderboard' : 'Right most often'}</p>
        <span className="-my-2">{seeAll('/leaderboard')}</span>
      </div>
      {!people ? (down ? <p role="status" className="mt-2 text-[13px] text-text-2">The ranking can’t be read right now. We keep trying.</p> : <div role="status" aria-label="Loading the ranking" className="mt-2 h-28 animate-pulse rounded-lg bg-bg" />)
        : !top.length ? <p className="mt-2 text-[13px] text-text-2">Nobody has a finished bet yet. Yours could be the first.</p> : (
          <ol className="mt-2 space-y-2">
            {top.map((r, i) => (
              <li key={r.who}>
                <button type="button" onClick={() => setWho(r.who)} className="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg bg-bg px-2.5 py-1.5 text-left hover:bg-elevated">
                  {ranked.length > 0 && <Trophy rank={(i + 1) as 1 | 2 | 3} size={26} />}
                  <span className="min-w-0 flex-1 text-[13px] font-medium">{name(r.who)}</span>
                  <span className="num text-[12px] text-text-2">{ranked.length ? `${r.right} of ${r.done} right` : `${r.done} of ${TO_RANK} finished`}</span>
                  {ranked.length > 0 && <span className="num w-10 text-right text-[14px] font-bold">{share(r)}%</span>}
                </button>
              </li>
            ))}
          </ol>
        )}
      {top.length > 0 && <p className="mt-auto pt-2 text-[12px] text-text-2">{ranked.length ? 'Tap a name for the full record.' : `The ranking starts after ${TO_RANK} finished bets.`}</p>}
      {shown && <RecordDialog record={shown} name={name(shown.who)} onClose={() => setWho(null)} />}
    </div>
  )
}
