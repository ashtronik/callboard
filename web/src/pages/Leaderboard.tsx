// Who is right most often, and whose markets earned the most.
import { useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import clsx from 'clsx'
import { Link } from 'react-router-dom'
import { useGSAP } from '@gsap/react'
import deployment from '../../../deployments/testnet.json'
import { RecordDialog } from '../components/RecordDialog'
import { Avatar, METAL, Trophy } from '../components/icons'
import { Container } from '../components/ui'
import { shortAddr, tusd, tusdSigned as signed } from '../lib/format'
import { loadRecords, profitOf, rank, share, TO_RANK, type TrackRecord } from '../lib/record'
import { useApp } from '../state'

gsap.registerPlugin(useGSAP)

const EVERY = 60_000
/** Rows shown before "Show all". */
const FIRST = 20

/** Null until read. Keeps the last answer when a new one can't be read. */
function useRecords() {
  const [people, setPeople] = useState<TrackRecord[] | null>(null)
  const [down, setDown] = useState(false)
  useEffect(() => {
    let alive = true
    const read = () => loadRecords().then((p) => { if (alive) { setPeople(p); setDown(false) } }, () => { if (alive) setDown(true) })
    read()
    const t = setInterval(() => { if (!document.hidden) read() }, EVERY)
    window.addEventListener('online', read)
    return () => { alive = false; clearInterval(t); window.removeEventListener('online', read) }
  }, [])
  return { people, down }
}

export function Leaderboard() {
  const { markets, marketsError, address } = useApp()
  const { people, down } = useRecords()
  const [open, setOpen] = useState<string | null>(null)
  const [tab, setTab] = useState<'callers' | 'creators'>('callers')

  const name = (a: string) => (a === address ? 'You' : a === deployment.admin ? 'Callboard' : shortAddr(a))
  const { ranked, rest } = useMemo(() => rank(people ?? []), [people])
  const creators = useMemo(() => {
    const map = new Map<string, { fees: bigint; volume: bigint; count: number }>()
    for (const m of markets ?? []) {
      const c = map.get(m.creator) ?? { fees: 0n, volume: 0n, count: 0 }
      c.fees += m.creator_fees; c.volume += m.volume; c.count += 1
      map.set(m.creator, c)
    }
    return [...map.entries()].filter(([, c]) => c.fees > 0n).sort((a, b) => (a[1].fees > b[1].fees ? -1 : 1))
  }, [markets])

  const all = (people ?? []).reduce((x, p) => ({ done: x.done + p.done, right: x.right + p.right }), { done: 0, right: 0 })
  const fees = (markets ?? []).reduce((x, m) => x + m.creator_fees, 0n)
  const callers = tab === 'callers'
  const rows: Row[] = callers
    ? ranked.map((r) => ({ key: r.who, who: name(r.who), detail: `${r.right} of ${r.done} right`, big: `${share(r)}%`, bar: share(r), end: signed(profitOf(r)), good: profitOf(r) >= 0n, open: () => setOpen(r.who) }))
    : creators.map(([a, c]) => ({ key: a, who: name(a), detail: `${c.count} ${c.count === 1 ? 'market' : 'markets'}`, big: tusd(c.fees), bar: Math.max(3, Number((c.fees * 100n) / creators[0][1].fees)), end: tusd(c.volume, 0) }))
  const unread = callers ? down && !people : !markets && !!marketsError, loading = !unread && (callers ? !people : !markets)
  const shown = open ? people?.find((p) => p.who === open) : undefined

  return (
    <div className="page-in">
      <Container className="space-y-8 py-8 md:py-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="display text-[34px] md:text-[44px]">Leaderboard</h1>
            <p className="mt-2 max-w-[52ch] text-[15px] text-text-2">The people who call it right most often, and the creators whose markets earned the most. Ranked by results, not by how much they bet.</p>
          </div>
          <dl className="grid shrink-0 grid-cols-3 gap-2 md:gap-3">
            {[
              { k: 'Finished bets', v: people ? all.done.toLocaleString('en-US') : '–' },
              { k: 'Called right', v: all.done ? `${share(all)}%` : '–' },
              { k: 'Creator fees', v: markets ? tusd(fees) : '–' },
            ].map((x) => (
              <div key={x.k} className="flex min-w-0 flex-col rounded-xl border border-border bg-card px-3 py-2.5 md:px-4">
                <dt className="order-2 text-[12px] text-text-2">{x.k}</dt>
                <dd className="fig break-words text-[18px] font-bold leading-tight min-[400px]:text-[20px] md:text-[24px]">{x.v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div role="tablist" aria-label="Ranking" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1 sm:inline-grid">
          {(['callers', 'creators'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={clsx('h-10 cursor-pointer rounded-lg px-4 text-[14px] font-semibold transition-colors sm:px-5', tab === t ? 'bg-brand-strong text-white' : 'text-text-2 hover:text-text')}>
              {t === 'callers' ? 'Best callers' : 'Top creators'}
            </button>
          ))}
        </div>

        {unread ? (
          <p role="status" className="rounded-xl border border-dashed border-border p-10 text-center text-text-2">{navigator.onLine ? 'The ranking can’t be read right now.' : 'You are offline.'} We keep trying.</p>
        ) : (
          <>
            {/* Pillars for one or two people would look like an empty stage. */}
            {rows.length >= 3 && <Podium key={tab} rows={rows.slice(0, 3)} />}
            <Table key={`${tab} rows`} rows={rows} loading={loading} metric={callers ? 'Called right' : 'Earned, tUSD'} last={callers ? 'Profit, tUSD' : 'Traded, tUSD'} you={address}
              empty={callers ? <>Nobody has {TO_RANK} finished bets yet, so there is no ranking to show. <Link to="/sports" className="font-semibold text-brand hover:underline">Call a match</Link></>
                : <>No creator has earned fees yet. <Link to="/create" className="font-semibold text-brand hover:underline">Open a market</Link></>}
              note={callers ? `It takes ${TO_RANK} finished bets on matches and players to get a rank. Tap a name for the full record.` : 'Fees earned on the markets they opened, all time.'} />
            {callers && rest.length > 0 && <Rest key="rest" people={rest} name={name} you={address} onOpen={setOpen} />}
          </>
        )}
      </Container>
      {shown && <RecordDialog record={shown} name={name(shown.who)} onClose={() => setOpen(null)} />}
    </div>
  )
}

interface Row { key: string; who: string; detail: string; big: string; bar: number; end: string; good?: boolean; open?: () => void }

const HEIGHTS = ['h-[132px] md:h-[152px]', 'h-[92px] md:h-[106px]', 'h-[64px] md:h-[74px]']

/** Top three on three separate slim pillars, one each in gold, silver and bronze, with a plain 1, 2, 3. Scores live in the table below. */
function Podium({ rows }: { rows: Row[] }) {
  const root = useRef<HTMLElement>(null)
  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.from('[data-pedestal]', { yPercent: 105, duration: 0.7, stagger: { each: 0.12, from: 'start' } })
        .from('[data-winner]', { y: 24, opacity: 0, duration: 0.5, stagger: { each: 0.12, from: 'start' } }, '-=0.35')
        .from('[data-trophy="1"]', { scale: 0.4, rotate: -12, duration: 0.6, ease: 'back.out(2.2)' }, '-=0.2')
    })
  }, { scope: root })
  // Three places: silver, gold, bronze (gold in the middle). Two places: gold left, silver right.
  const order = rows.length >= 3 ? [1, 0, 2] : [0, 1]
  return (
    <section ref={root} aria-label="Top three" className="panel-glow relative overflow-hidden rounded-3xl border border-border px-3 pt-8 md:px-10">
      <ol className="relative flex items-end justify-center gap-1 md:gap-4">
        {order.map((i) => {
          const r = rows[i]
          if (!r) return null
          const m = METAL[i]
          const rank = (i + 1) as 1 | 2 | 3
          const first = i === 0
          return (
            <li key={r.key} className="flex w-[92px] flex-col items-center text-center md:w-[100px]">
              <div data-winner className="flex flex-col items-center">
                <span className="relative">
                  <Avatar address={r.key} size={first ? 76 : 58} ring={m.b} />
                  <span data-trophy={rank} className={`absolute -bottom-2 -right-3 grid place-items-center rounded-full border border-border bg-card ${first ? 'size-9' : 'size-7'}`}>
                    <Trophy rank={rank} size={first ? 26 : 20} plain />
                  </span>
                </span>
                <p className="mb-3 mt-3 max-w-full break-words text-[14px] font-semibold leading-tight md:text-[15px]">{r.who}</p>
              </div>
              <div data-pedestal className={`w-[64px] rounded-t-xl md:w-[76px] ${HEIGHTS[i]}`} style={{ background: m.b, color: m.ink }}>
                <p className={`pt-4 font-bold leading-none ${first ? 'text-[36px] md:text-[42px]' : 'text-[28px] md:text-[32px]'}`}>{rank}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const nameButton = '-my-1.5 min-h-9 min-w-9 cursor-pointer text-left font-semibold hover:underline'

/** Full ranking: rank, picture, name, detail, a bar and the value. */
function Table({ rows, loading, metric, last, note, empty, you }: { rows: Row[]; loading: boolean; metric: string; last: string; note: string; empty: React.ReactNode; you: string | null }) {
  const [all, setAll] = useState(false)
  const cols = 'grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 px-4 md:grid-cols-[48px_minmax(0,1fr)_220px_120px] md:px-6'
  return (
    <section aria-label="Ranking" className="overflow-hidden rounded-2xl border border-border bg-card">
      {(loading || rows.length > 0) && (
        <div className={clsx(cols, 'border-b border-border bg-surface/60 py-2.5 text-[12px] font-medium text-text-2')}>
          <span>Rank</span><span>Name</span><span className="text-right md:text-left">{metric}</span><span className="hidden text-right md:block">{last}</span>
        </div>
      )}
      {loading ? <div role="status" aria-label="Loading the ranking">{[0, 1, 2].map((i) => <div key={i} className="mx-4 my-3 h-12 animate-pulse rounded-lg bg-elevated md:mx-6" />)}</div>
        : !rows.length ? <p className="px-6 py-8 text-center text-[14px] text-text-2">{empty}</p> : (
          <ol>
            {rows.slice(0, all ? undefined : FIRST).map((r, i) => (
              <li key={r.key} className={clsx(cols, 'border-b border-border/60 py-3 transition-colors last:border-0 hover:bg-elevated/40', r.key === you && 'bg-brand-soft/40')}>
                <span className={clsx('num grid size-8 place-items-center rounded-full text-[13px] font-bold', i >= 3 && 'bg-elevated text-text-2')} style={i < 3 ? { background: METAL[i].b, color: METAL[i].ink } : undefined}>{i + 1}</span>
                <span className="flex min-w-0 items-center gap-3">
                  <span className="max-[359px]:hidden"><Avatar address={r.key} size={36} /></span>
                  <span className="min-w-0">
                    <span className="block break-words text-[14px] font-semibold">{r.open ? <button type="button" onClick={r.open} className={nameButton}>{r.who}</button> : r.who}</span>
                    <span className="block text-[12.5px] text-text-2">{r.detail}</span>
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="prob-track hidden h-2 flex-1 overflow-hidden rounded-full md:block" aria-hidden><span className="block h-full rounded-full bg-brand-strong" style={{ width: `${r.bar}%` }} /></span>
                  <span className="num text-right text-[15px] font-bold md:min-w-16">{r.big}</span>
                </span>
                <span className={clsx('num hidden text-right text-[14px] font-semibold md:block', r.good === undefined ? '' : r.good ? 'text-yes' : 'text-no')}>{r.end}</span>
              </li>
            ))}
          </ol>
        )}
      {!all && rows.length > FIRST && <More n={rows.length} onClick={() => setAll(true)} />}
      <p className="border-t border-border px-4 py-2.5 text-[12.5px] text-text-2 md:px-6">{note}</p>
    </section>
  )
}

const More = ({ n, onClick }: { n: number; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="h-11 w-full cursor-pointer border-t border-border text-[14px] font-semibold text-brand hover:bg-elevated/40">Show all {n}</button>
)

/** People on their way to a rank. */
function Rest({ people, name, you, onOpen }: { people: TrackRecord[]; name: (a: string) => string; you: string | null; onOpen: (who: string) => void }) {
  const [all, setAll] = useState(false)
  // Somebody looking for themselves should not have to open the whole list.
  const mine = people.filter((p) => p.who === you), list = [...mine, ...people.filter((p) => p.who !== you)]
  return (
    <section aria-label="On the way to a rank" className="overflow-hidden rounded-2xl border border-border bg-card">
      <h2 className="border-b border-border px-4 py-3 text-[15px] font-semibold md:px-6">On the way to a rank</h2>
      <ul>
        {list.slice(0, all ? undefined : FIRST).map((p) => (
          <li key={p.who} className={clsx('flex items-center gap-3 border-b border-border/60 px-4 py-3 last:border-0 md:px-6', p.who === you && 'bg-brand-soft/40')}>
            <Avatar address={p.who} size={36} />
            <span className="min-w-0 flex-1">
              <button type="button" onClick={() => onOpen(p.who)} className={clsx(nameButton, 'text-[14px]')}>{name(p.who)}</button>
              <span className="block text-[12.5px] text-text-2">{p.done} of {TO_RANK} finished</span>
            </span>
            <span className="num text-[14px] font-semibold">{p.right} right</span>
          </li>
        ))}
      </ul>
      {!all && list.length > FIRST && <More n={list.length} onClick={() => setAll(true)} />}
    </section>
  )
}
