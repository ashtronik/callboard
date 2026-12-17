import { useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { useApp } from '../state'
import { fetchTrades, type TradeEvent } from '../lib/chain'
import { config } from '../lib/config'
import { compact, shortAddr, tusd } from '../lib/format'
import { Avatar, IconTrophy, Trophy } from '../components/icons'

gsap.registerPlugin(useGSAP)
import deployment from '../../../deployments/testnet.json'


export function Leaderboard() {
  const { markets, address } = useApp()
  const [trades, setTrades] = useState<TradeEvent[] | null>(null)
  const since = useMemo(() => (markets?.length ? Math.min(...markets.map((m) => Number(m.created_at))) : undefined), [markets])
  useEffect(() => { if (since !== undefined) fetchTrades(undefined, since).then(setTrades).catch(() => setTrades([])) }, [since])

  const name = (a: string) => {
    if (a === address) return 'You'
    if (a === deployment.admin) return 'Callboard curated'
    return shortAddr(a)
  }

  const creators = useMemo(() => {
    const map = new Map<string, { fees: bigint; volume: bigint; count: number }>()
    for (const m of markets ?? []) {
      const c = map.get(m.creator) ?? { fees: 0n, volume: 0n, count: 0 }
      c.fees += m.creator_fees; c.volume += m.volume; c.count += 1
      map.set(m.creator, c)
    }
    return [...map.entries()].sort((a, b) => Number(b[1].fees - a[1].fees)).slice(0, 15)
  }, [markets])

  const traders = useMemo(() => {
    const map = new Map<string, { volume: bigint; count: number }>()
    for (const t of trades ?? []) {
      const c = map.get(t.trader) ?? { volume: 0n, count: 0 }
      c.volume += t.amount; c.count += 1
      map.set(t.trader, c)
    }
    return [...map.entries()].sort((a, b) => Number(b[1].volume - a[1].volume)).slice(0, 15)
  }, [trades])

  const [tab, setTab] = useState<'traders' | 'creators'>('traders')
  const totalVol = (trades ?? []).reduce((x, t) => x + t.amount, 0n)
  const totalFees = (markets ?? []).reduce((x, m) => x + m.creator_fees, 0n)
  const traderCount = new Set((trades ?? []).map((t) => t.trader)).size

  const rows: Row[] = tab === 'traders'
    ? traders.map(([a, c]) => ({ key: a, who: name(a), you: a === address, detail: `${c.count} ${c.count === 1 ? 'trade' : 'trades'}`, value: c.volume, digits: 0, share: totalVol > 0n ? Number((c.volume * 1000n) / totalVol) / 10 : 0 }))
    : creators.map(([a, c]) => ({ key: a, who: name(a), you: a === address, detail: `${c.count} ${c.count === 1 ? 'market' : 'markets'} · ${tusd(c.volume, 0)} tUSD traded`, value: c.fees, digits: 2, share: totalFees > 0n ? Number((c.fees * 1000n) / totalFees) / 10 : 0 }))
  const loading = tab === 'traders' ? trades === null : markets === null

  return (
    <div className="page-in mx-auto max-w-[1200px] space-y-8 px-4 py-8 md:px-6 md:py-10">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="display flex items-center gap-3 text-[34px] md:text-[44px]"><IconTrophy size={36} className="text-gold" />Leaderboard</h1>
          <p className="mt-2 max-w-[52ch] text-[15px] text-text-2">The most active traders this week, and the creators whose markets earned the most. Creators earn 1% of every trade on markets they open.</p>
        </div>
        <dl className="grid grid-cols-3 gap-2 md:gap-3">
          {[
            { k: 'Traders this week', v: trades === null ? '…' : String(traderCount), c: 'text-brand' },
            { k: 'Volume, 7 days', v: trades === null ? '…' : compact(totalVol), c: 'text-cyan' },
            { k: 'Paid to creators', v: markets === null ? '…' : tusd(totalFees, 2), c: 'text-gold' },
          ].map((x) => (
            <div key={x.k} className="rounded-xl border border-border bg-card px-3 py-2.5 md:px-4">
              <dd className={`num text-[20px] font-bold leading-tight md:text-[24px] ${x.c}`}>{x.v}</dd>
              <dt className="text-[11px] text-text-2 md:text-[12px]">{x.k}</dt>
            </div>
          ))}
        </dl>
      </div>

      <div role="tablist" aria-label="Ranking" className="inline-grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1">
        {(['traders', 'creators'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`h-10 cursor-pointer rounded-lg px-5 text-[14px] font-semibold transition-colors ${tab === t ? 'bg-brand-strong text-white shadow-[0_8px_24px_-10px_rgb(47_123_255/0.9)]' : 'text-text-2 hover:text-text'}`}>
            {t === 'traders' ? 'Top traders' : 'Top creators'}
          </button>
        ))}
      </div>

      {rows.length > 0 && <Podium key={tab} rows={rows.slice(0, 3)} unit={tab === 'traders' ? 'traded' : 'earned'} />}

      <Table rows={rows} loading={loading} metric={tab === 'traders' ? 'Volume' : 'Earned'}
        note={tab === 'traders' ? 'Volume traded in the last 7 days. Testnet keeps about 7 days of trade history.' : 'Fees earned on their markets, all time.'} />
      <p className="text-xs text-text-2">Contract {shortAddr(config.callboardId)} on Stellar testnet.</p>
    </div>
  )
}

interface Row { key: string; who: string; you: boolean; detail: string; value: bigint; digits: number; share: number }

const METALS = [
  { name: 'gold', ring: 'rgb(255 194 61 / 0.9)', face: 'linear-gradient(180deg,#ffd76a 0%,#e9a71f 18%,#8a5a07 100%)', top: '#ffe9a8', text: '#5c3a00', glow: 'rgb(255 194 61 / 0.45)', h: 'h-[132px] md:h-[176px]' },
  { name: 'silver', ring: 'rgb(214 224 238 / 0.85)', face: 'linear-gradient(180deg,#eef3fa 0%,#aab6c8 18%,#4a566b 100%)', top: '#ffffff', text: '#323c4e', glow: 'rgb(200 212 230 / 0.35)', h: 'h-[100px] md:h-[132px]' },
  { name: 'bronze', ring: 'rgb(230 145 85 / 0.9)', face: 'linear-gradient(180deg,#ffc495 0%,#d27a3f 18%,#6b3514 100%)', top: '#ffd9b8', text: '#4d2308', glow: 'rgb(230 145 85 / 0.4)', h: 'h-[78px] md:h-[104px]' },
]

/** Top three on metal pedestals: gold in the middle and highest, silver left, bronze right. */
function Podium({ rows, unit }: { rows: Row[]; unit: string }) {
  const root = useRef<HTMLElement>(null)
  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.from('[data-pedestal]', { scaleY: 0, transformOrigin: '50% 100%', duration: 0.7, stagger: { each: 0.12, from: 'start' } })
        .from('[data-winner]', { y: 24, opacity: 0, duration: 0.5, stagger: { each: 0.12, from: 'start' } }, '-=0.35')
        .from('[data-trophy="1"]', { scale: 0.4, rotate: -12, duration: 0.6, ease: 'back.out(2.2)' }, '-=0.2')
    })
  }, { scope: root })
  // Three places: silver, gold, bronze (gold in the middle). Two places: gold left, silver right.
  const order = rows.length >= 3 ? [1, 0, 2] : [0, 1]
  return (
    <section ref={root} aria-label="Top three" className="panel-glow relative overflow-hidden rounded-3xl border border-border px-3 pt-8 md:px-10">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[320px] w-[520px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(255_194_61/0.16),transparent)]" />
      <ol className={`relative mx-auto grid items-end gap-2 md:gap-6 ${order.length === 3 ? 'max-w-[860px] grid-cols-3' : 'max-w-[580px] grid-cols-2'}`}>
        {order.map((i) => {
          const r = rows[i]
          const m = METALS[i]
          const rank = (i + 1) as 1 | 2 | 3
          if (!r) return <li key={`e${i}`} aria-hidden />
          return (
            <li key={r.key} className="flex flex-col items-center text-center">
              <div data-winner className="flex w-full flex-col items-center">
                <span data-trophy={rank} className="mb-2"><Trophy rank={rank} size={i === 0 ? 58 : 42} /></span>
                <span className="relative">
                  <Avatar address={r.key} size={i === 0 ? 68 : 54} ring={m.ring} />
                  {r.you && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-brand-strong px-1.5 text-[10px] font-bold text-white">You</span>}
                </span>
                <p className="mt-3 max-w-full truncate text-[13px] font-semibold md:text-[15px]">{r.who}</p>
                <p className="num mt-0.5 text-[17px] font-bold md:text-[24px]">{tusd(r.value, r.digits)}<span className="ml-1 text-[11px] font-medium text-text-2 md:text-[12px]">tUSD</span></p>
                <p className="mb-3 text-[11px] text-text-2 md:text-[12px]">{unit} · {r.share}%</p>
              </div>
              <div data-pedestal className={`relative w-full overflow-hidden rounded-t-2xl ${m.h}`}
                style={{ background: m.face, boxShadow: `0 -18px 50px -18px ${m.glow}, inset 0 2px 0 ${m.top}` }}>
                <div aria-hidden className="absolute inset-0 bg-[repeating-linear-gradient(115deg,rgb(255_255_255/0.08)_0_2px,transparent_2px_14px)]" />
                <div aria-hidden className="absolute inset-y-0 left-0 w-1/3 bg-[linear-gradient(90deg,rgb(255_255_255/0.22),transparent)]" />
                <span className="num relative mt-2 block text-[44px] font-black leading-none md:mt-3 md:text-[64px]"
                  style={{ color: m.text, textShadow: '0 1px 0 rgb(255 255 255 / 0.55), 0 -1px 0 rgb(0 0 0 / 0.25)' }}>{rank}</span>
                <span className="sr-only">{['First', 'Second', 'Third'][i]} place</span>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** Full ranking: rank, avatar, name, detail, value and a share-of-total bar. */
function Table({ rows, loading, metric, note }: { rows: Row[]; loading: boolean; metric: string; note: string }) {
  const top = rows[0]?.value ?? 0n
  const medal = ['bg-[linear-gradient(140deg,#ffe58a,#c8890f)] text-[#3a2600]', 'bg-[linear-gradient(140deg,#ffffff,#8a97ab)] text-[#1d2533]', 'bg-[linear-gradient(140deg,#ffcfa3,#a85a26)] text-[#2e1405]']
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="grid grid-cols-[40px_1fr_auto] items-center gap-3 border-b border-border bg-surface/60 px-4 py-2.5 text-[12px] font-medium text-text-2 md:grid-cols-[48px_1fr_220px_120px] md:px-6">
        <span>Rank</span><span>Name</span><span className="hidden md:block">Share of total</span><span className="text-right">{metric}</span>
      </div>
      <ol>
        {loading && [0, 1, 2].map((i) => <li key={i} className="mx-4 my-3 h-12 animate-pulse rounded-lg bg-elevated md:mx-6" />)}
        {!loading && rows.length === 0 && <li className="px-6 py-8 text-center text-sm text-text-2">Nothing here yet. Make a trade or open a market to get on the board.</li>}
        {rows.map((r, i) => (
          <li key={r.key} className={`grid grid-cols-[40px_1fr_auto] items-center gap-3 border-b border-border/60 px-4 py-3 transition-colors last:border-0 hover:bg-elevated/40 md:grid-cols-[48px_1fr_220px_120px] md:px-6 ${r.you ? 'bg-brand-soft/40' : ''}`}>
            <span className={`num grid h-8 w-8 place-items-center rounded-full text-[13px] font-bold ${i < 3 ? medal[i] : 'bg-elevated text-text-2'}`}>{i + 1}</span>
            <span className="flex min-w-0 items-center gap-3">
              <Avatar address={r.key} size={36} />
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{r.who}{r.you && <span className="ml-2 rounded bg-brand-strong px-1.5 text-[10px] font-bold text-white">You</span>}</span>
                <span className="block truncate text-[12px] text-text-2">{r.detail}</span>
              </span>
            </span>
            <span className="hidden items-center gap-3 md:flex">
              <span className="prob-track h-2 flex-1 overflow-hidden rounded-full">
                <span className="prob-fill block h-full rounded-full bg-[linear-gradient(90deg,#1f5fe0,#2ed3f0)]"
                  style={{ width: `${top > 0n ? Math.max(3, Number((r.value * 100n) / top)) : 0}%`, ['--glow' as string]: 'rgb(46 211 240 / 0.6)' }} />
              </span>
              <span className="num w-12 text-right text-[12px] text-text-2">{r.share}%</span>
            </span>
            <span className="num text-right text-[15px] font-bold">{tusd(r.value, r.digits)}<span className="ml-1 text-[11px] font-medium text-text-2">tUSD</span></span>
          </li>
        ))}
      </ol>
      <p className="border-t border-border px-4 py-2.5 text-[12px] text-text-2 md:px-6">{note}</p>
    </section>
  )
}
