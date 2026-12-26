// Home page building blocks: hero art, trending cards with real price lines,
// and the account / position / leaderboard strip.
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { priceYesBps, type Market, type TradeEvent } from '../lib/chain'
import { compact, shortAddr, timeLeft, tusd, tusdDown } from '../lib/format'
import { categoryOf } from '../lib/categories'
import { crestFor, displayQuestion, outcomeKind } from '../lib/groups'
import { valueOf, type PositionRow } from '../lib/recent'
import { useApp } from '../state'
import { CategoryIcon, IconArrowRight, IconFlame, IconTrophy, IconWallet, Trophy } from './icons'
import deployment from '../../../deployments/testnet.json'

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

/* ---------- Hero art ---------- */

/** Decorative scene: a rising probability line over a board grid, a ball, and one live market chip. */
export function HeroArt({ featured }: { featured: Market | null }) {
  const p = featured ? pct(featured) : null
  return (
    <div className="relative h-[260px] w-full select-none md:h-[320px]" aria-hidden>
      <svg viewBox="0 0 560 340" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="hero-line" x1="0" x2="1">
            <stop offset="0" stopColor="#2f6fe8" stopOpacity="0.2" />
            <stop offset="0.6" stopColor="#4f8cff" />
            <stop offset="1" stopColor="#9cdcff" />
          </linearGradient>
          <linearGradient id="hero-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3d7dff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#3d7dff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="ball" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#5b8dff" />
            <stop offset="0.45" stopColor="#1f45b8" />
            <stop offset="1" stopColor="#081638" />
          </radialGradient>
          <radialGradient id="ball-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#3d7dff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#3d7dff" stopOpacity="0" />
          </radialGradient>
          <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <clipPath id="ball-clip"><circle cx="430" cy="236" r="78" /></clipPath>
        </defs>
        {/* Board grid */}
        {Array.from({ length: 8 }, (_, i) => <line key={`h${i}`} x1="0" x2="560" y1={30 + i * 40} y2={30 + i * 40} stroke="#6aa3ff" strokeOpacity="0.07" />)}
        {Array.from({ length: 12 }, (_, i) => <line key={`v${i}`} y1="0" y2="340" x1={20 + i * 48} x2={20 + i * 48} stroke="#6aa3ff" strokeOpacity="0.05" />)}
        {/* Bars rising behind the line */}
        {[0.18, 0.26, 0.22, 0.34, 0.3, 0.44, 0.4, 0.55, 0.62].map((h, i) => (
          <rect key={i} x={40 + i * 40} y={300 - h * 260} width="22" height={h * 260} rx="3" fill="#3d7dff" opacity={0.06 + i * 0.018} />
        ))}
        {/* Rising line */}
        <path d="M20 270 L90 238 L140 252 L200 198 L250 214 L310 150 L360 166 L420 96 L470 70" fill="none" />
        <path d="M20 270 L90 238 L140 252 L200 198 L250 214 L310 150 L360 166 L420 96 L470 70 L470 340 L20 340 Z" fill="url(#hero-area)" />
        <path d="M20 270 L90 238 L140 252 L200 198 L250 214 L310 150 L360 166 L420 96 L470 70" fill="none" stroke="url(#hero-line)" strokeWidth="4" strokeLinejoin="round" filter="url(#glow)" />
        <path d="M455 58 L478 66 L466 86" fill="none" stroke="#9cdcff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" filter="url(#glow)" />
        <circle cx="470" cy="70" r="6" fill="#e8f2ff" filter="url(#glow)" />
        {/* Ball */}
        <circle cx="430" cy="236" r="118" fill="url(#ball-glow)" />
        <circle cx="430" cy="236" r="78" fill="url(#ball)" />
        <g clipPath="url(#ball-clip)" fill="#071230" stroke="#7fa6ff" strokeOpacity="0.35" strokeWidth="2">
          <polygon points="430,206 457,226 447,258 413,258 403,226" />
          {[0, 72, 144, 216, 288].map((r) => (
            <g key={r} transform={`rotate(${r} 430 236)`}>
              <polygon points="430,138 452,152 446,176 414,176 408,152" />
              <line x1="430" y1="206" x2="430" y2="176" />
            </g>
          ))}
        </g>
        <circle cx="430" cy="236" r="78" fill="none" stroke="#9cc2ff" strokeOpacity="0.35" strokeWidth="1.5" />
        <ellipse cx="404" cy="196" rx="26" ry="12" fill="#fff" opacity="0.12" transform="rotate(-30 404 196)" />
      </svg>
      {featured && p !== null && (
        <Link to={`/m/${featured.id}`} className="pointer-events-auto absolute left-2 top-3 max-w-[260px] rounded-xl border border-border-hover/80 bg-card/90 px-3.5 py-2.5 backdrop-blur md:left-6 md:top-6"
          aria-label={`Live: ${displayQuestion(featured)}`}>
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-brand"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-yes" />Live market</span>
          <span className="mt-1 line-clamp-2 block text-[13px] font-semibold leading-snug text-text">{displayQuestion(featured)}</span>
          <span className="num mt-1.5 flex gap-3 text-[15px] font-bold"><span className="text-yes">YES {p}%</span><span className="text-no">NO {100 - p}%</span></span>
        </Link>
      )}
    </div>
  )
}

/* ---------- Trending cards ---------- */

/**
 * Price line from real trades only. With fewer than two trades there is no
 * history to draw, so the card says so instead of inventing a line.
 */
export function Sparkline({ points, current, className }: { points: number[]; current: number; className?: string }) {
  const data = [...points, current]
  if (points.length < 2) {
    return (
      <div className={clsx('flex h-10 items-center gap-2', className)}>
        <span className="h-px flex-1 border-t border-dashed border-border-hover" />
        <span className="text-[11px] text-muted">{points.length === 0 ? 'No trades yet' : '1 trade so far'}</span>
      </div>
    )
  }
  const lo = Math.max(0, Math.min(...data) - 5), hi = Math.min(100, Math.max(...data) + 5)
  const w = 200, h = 40
  const xy = data.map((v, i) => [(i / (data.length - 1)) * w, h - ((v - lo) / (hi - lo || 1)) * h] as const)
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const up = current >= data[0]
  const color = up ? '#4cc38f' : '#f27a76'
  const id = `spark-${up ? 'up' : 'down'}`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={clsx('h-10 w-full', className)} role="img" aria-label={`YES price over the last ${points.length} trades`}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity="0.28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

export function TrendCard({ m, trades }: { m: Market; trades: TradeEvent[] | null }) {
  const { now } = useApp()
  const p = pct(m)
  const mine = (trades ?? []).filter((t) => t.id === m.id).map((t) => t.priceYesBps / 100)
  const crest = crestOfMarket(m)
  return (
    <Link to={`/m/${m.id}`} className="lift group flex flex-col rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <CategoryIcon category={categoryOf(m)} img={crest || undefined} asset={assetOf(m)} size={40} />
        <span className="text-[12px] text-text-2">{timeLeft(m.close_time, now)}</span>
      </div>
      <p className="mt-3 line-clamp-2 min-h-[2.6em] text-[15px] font-semibold leading-snug">{displayQuestion(m)}</p>
      <div className="mt-3 flex items-baseline gap-4">
        <span className="num text-[26px] font-bold leading-none text-yes">{p}%</span>
        <span className="num text-[26px] font-bold leading-none text-no">{100 - p}%</span>
        <span className="ml-auto text-[11px] text-text-2">YES · NO</span>
      </div>
      <Sparkline points={trades === null ? [] : mine} current={p} className="mt-3" />
      <div className="mt-2 flex items-center justify-between text-[12px] text-text-2">
        <span>{categoryOf(m)}</span>
        <span className="num">{compact(m.volume)} tUSD vol</span>
      </div>
    </Link>
  )
}

export function SectionTitle({ icon, title, action }: { icon?: React.ReactNode; title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-4">
      <h2 className="flex items-center gap-2 text-[20px] font-semibold tracking-[-0.01em] md:text-[22px]">{icon}{title}</h2>
      {action}
    </div>
  )
}

const seeAllClass = 'inline-flex cursor-pointer items-center gap-1 text-[13px] font-semibold text-brand hover:underline'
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

export const flame = <IconFlame size={20} className="text-[#ff9b4a]" />

/* ---------- Account strip ---------- */

export function PortfolioSnapshot({ rows }: { rows: PositionRow[] | null }) {
  const { address, balance, openSignIn } = useApp()
  if (!address) {
    return (
      <div className="panel-glow flex flex-col justify-between gap-4 rounded-2xl border border-border p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><IconWallet size={20} /></span>
          <div><p className="font-semibold">Start with 1,000 tUSD</p><p className="text-[13px] text-text-2">Sign in and make your first call. Test money only.</p></div>
        </div>
        <button onClick={openSignIn} className="inline-flex w-fit items-center gap-2 rounded-lg bg-brand-strong px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-brand-hover">Sign in <IconArrowRight size={16} /></button>
      </div>
    )
  }
  const value = (rows ?? []).reduce((s, r) => s + valueOf(r), 0n)
  const net = (rows ?? []).reduce((s, r) => s + valueOf(r) + r.received - r.paid, 0n)
  const total = balance === null || rows === null ? null : balance + value
  return (
    <Link to="/portfolio" className="panel-glow lift group flex flex-col rounded-2xl border border-border p-5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2.5 font-semibold"><span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-soft text-brand"><IconWallet size={18} /></span>Your portfolio</span>
        <IconArrowRight size={16} className="text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
      </div>
      <p className="mt-4 text-[12px] text-text-2">Total value</p>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="num text-[30px] font-bold leading-tight tracking-[-0.02em]">{total === null ? '…' : tusd(total)}</span>
        <span className="text-[14px] text-text-2">tUSD</span>
        {rows && rows.length > 0 && (
          <span className={clsx('num rounded-md px-1.5 py-0.5 text-[12px] font-semibold', net >= 0n ? 'bg-yes text-on-yes' : 'bg-no text-on-no')}>
            {net >= 0n ? '+' : '−'}{tusd(net < 0n ? -net : net)}
          </span>
        )}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-3 text-[12px]">
        <div><dt className="text-text-2">Cash</dt><dd className="num text-[14px] font-semibold">{balance === null ? '…' : tusdDown(balance)}</dd></div>
        <div><dt className="text-text-2">In positions</dt><dd className="num text-[14px] font-semibold">{rows ? tusd(value) : '…'}</dd></div>
        <div><dt className="text-text-2">Open</dt><dd className="num text-[14px] font-semibold">{rows ? rows.length : '…'}</dd></div>
      </dl>
    </Link>
  )
}

export function TopPosition({ rows }: { rows: PositionRow[] | null }) {
  const { now } = useApp()
  const isOpen = (r: PositionRow) => r.m.status.tag === 'Open' && Number(r.m.close_time) * 1000 > now
  // Biggest open position first (it can be sold); otherwise the biggest one still waiting for its result.
  const top = (rows ?? []).filter((r) => !r.m.resolution || r.m.resolution.tag === 'Pending')
    .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || Number(valueOf(b) - valueOf(a)))[0]
  const canSell = top ? isOpen(top) : false
  if (!top) {
    return (
      <div className="flex flex-col justify-center rounded-2xl border border-dashed border-border-hover bg-surface/60 p-5">
        <p className="font-semibold">Your position</p>
        <p className="mt-1 text-[13px] text-text-2">Positions you buy show up here with their value and a quick way to sell.</p>
      </div>
    )
  }
  const yes = top.yes >= top.no
  const shares = yes ? top.yes : top.no
  const price = yes ? pct(top.m) : 100 - pct(top.m)
  const v = valueOf(top)
  const pl = v + top.received - top.paid
  const crest = crestOfMarket(top.m)
  return (
    <div className="lift relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card p-5">
      <span aria-hidden className={clsx('absolute inset-x-0 top-0 h-1', yes ? 'bg-yes' : 'bg-no')} />
      <p className="flex items-center justify-between text-[13px] font-semibold">Your biggest position<span className={clsx('rounded-md px-2 py-0.5 text-[11px] font-bold', yes ? 'bg-yes text-on-yes' : 'bg-no text-on-no')}>{yes ? 'YES' : 'NO'}</span></p>
      <div className="mt-3 flex items-start gap-3">
        <CategoryIcon category={categoryOf(top.m)} img={crest || undefined} asset={assetOf(top.m)} size={44} />
        <div className="min-w-0">
          <Link to={`/m/${top.m.id}`} className="line-clamp-2 text-[14px] font-semibold leading-snug hover:underline">{displayQuestion(top.m)}</Link>
          <p className="num mt-1 text-[12px] text-text-2">{tusd(shares)} shares · price now {price}¢</p>
        </div>
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <div>
          <p className="text-[12px] text-text-2">Current value</p>
          <p className="num text-[20px] font-bold leading-tight">{tusd(v)} <span className="text-[12px] font-medium text-text-2">tUSD</span></p>
          {top.paid > 0n && <p className={clsx('num mt-1 inline-flex rounded-md px-1.5 py-0.5 text-[12px] font-bold ring-1 ring-inset', pl >= 0n ? 'bg-yes/15 text-yes ring-yes/50' : 'bg-no/15 text-no ring-no/50')}>{pl >= 0n ? '▲ +' : '▼ −'}{tusd(pl < 0n ? -pl : pl)}</p>}
        </div>
        {canSell ? (
          <Link to={`/m/${top.m.id}?sell=${yes ? 'yes' : 'no'}`} className={clsx('rounded-xl px-5 py-2.5 text-[14px] font-bold transition-[filter] hover:brightness-110', yes ? 'bg-yes text-on-yes shadow-[0_8px_22px_-10px_rgb(24_236_117/0.9)]' : 'bg-no text-on-no shadow-[0_8px_22px_-10px_rgb(255_46_72/0.9)]')}>Sell</Link>
        ) : (
          <Link to={`/m/${top.m.id}`} className="rounded-xl px-4 py-2.5 text-[13px] font-semibold text-text-2 ring-1 ring-inset ring-border hover:text-text">Trading closed</Link>
        )}
      </div>
    </div>
  )
}

export function MiniLeaderboard({ trades }: { trades: TradeEvent[] | null }) {
  const { address } = useApp()
  const map = new Map<string, bigint>()
  for (const t of trades ?? []) map.set(t.trader, (map.get(t.trader) ?? 0n) + t.amount)
  const top = [...map.entries()].sort((a, b) => Number(b[1] - a[1])).slice(0, 3)
  const name = (a: string) => (a === address ? 'You' : a === deployment.admin ? 'Callboard curated' : shortAddr(a))
  return (
    <div className="flex flex-col rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 font-semibold"><IconTrophy size={18} className="text-[#f0b429]" />Leaderboard</p>
        {seeAll('/leaderboard')}
      </div>
      <ol className="mt-3 space-y-2">
        {trades === null && <li className="h-24 animate-pulse rounded-lg bg-elevated" />}
        {trades !== null && top.length === 0 && <li className="text-[13px] text-text-2">No trades in the last 7 days.</li>}
        {top.map(([a, v], i) => (
          <li key={a} className="flex items-center gap-3 rounded-lg bg-surface/70 px-2.5 py-1.5">
            <Trophy rank={(i + 1) as 1 | 2 | 3} size={26} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{name(a)}</span>
            <span className="num text-[13px] font-semibold">{tusd(v, 0)} <span className="font-normal text-text-2">tUSD</span></span>
          </li>
        ))}
      </ol>
      <p className="mt-auto pt-2 text-[11px] text-text-2">Volume traded, last 7 days</p>
    </div>
  )
}
