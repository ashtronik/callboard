import { Link } from 'react-router-dom'
import { outcomeOf, type Market } from '../lib/chain'
import { LEAGUES, eventPrices, isTwoWay, type MatchEvent } from '../lib/groups'
import { compact } from '../lib/format'
import { useApp } from '../state'
import type { Pick } from './QuickTrade'
import { CategoryTag, OutcomeHead, OutcomeRow, Status } from './ui'

export function Crest({ src, name, size = 28 }: { src: string; name: string; size?: number }) {
  if (src) return <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 object-contain" style={{ width: size, height: size }} />
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase()
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-elevated font-semibold text-text-2" style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.36)) }} aria-hidden>
      {initials}
    </span>
  )
}

function kickoffLabel(sec: number, now: number) {
  const d = new Date(sec * 1000)
  const diff = sec - now / 1000
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  if (diff <= 0) return 'Started'
  if (diff < 86400 && d.getDate() === new Date(now).getDate()) return `Today ${time}`
  return `${d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`
}

/** Both crests as one matchup badge. Teams without a crest get initials. */
function Matchup({ ev }: { ev: MatchEvent }) {
  return (
    <span className="flex shrink-0 items-center -space-x-1.5" aria-hidden>
      <span className="grid h-8 w-8 place-items-center rounded-full border border-border bg-surface"><Crest src={ev.homeImg} name={ev.home} size={22} /></span>
      <span className="grid h-8 w-8 place-items-center rounded-full border border-border bg-surface"><Crest src={ev.awayImg} name={ev.away} size={22} /></span>
    </span>
  )
}

/** A match as one outcome group: each side (and the draw) with chance and share price. */
export function MatchCard({ ev, onPick }: { ev: MatchEvent; onPick?: (p: Pick) => void }) {
  const { now } = useApp()
  const p = eventPrices(ev)
  const league = LEAGUES[ev.league]
  const two = isTwoWay(ev)
  const started = ev.kickoff * 1000 <= now
  const closed = ev.resolved || started
  const total = p.home !== null && p.draw !== null && p.away !== null ? p.home + p.draw + p.away : null
  const row = (m: Market | undefined, label: string, pct: number | null, yes: boolean, title: string, crest?: string) => {
    if (!m || pct === null) return null
    const o = outcomeOf(m)
    const won = o === (yes ? 'Yes' : 'No')
    return (
      <OutcomeRow key={label} label={label} pct={pct} won={won} lost={!!o && !won} closed={closed || !!o}
        onBuy={onPick && !closed && !o ? () => onPick({ m, yes, title, crest }) : undefined} />
    )
  }
  return (
    <article className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 transition-[border-color,box-shadow] duration-200 hover:border-border-hover">
      <header className="flex items-center justify-between gap-2">
        <CategoryTag>{league?.name ?? ev.league}</CategoryTag>
        {ev.resolved ? <Status>Full time</Status> : started ? <Status>Awaiting result</Status> : <span className="text-[12px] text-text-2">{kickoffLabel(ev.kickoff, now)}</span>}
      </header>
      <div className="flex items-center gap-3">
        <Matchup ev={ev} />
        <h3 className="min-w-0 text-[16px] font-semibold leading-snug md:text-[17px]">
          {ev.homeMkt ? <Link to={`/m/${ev.homeMkt.id}`} className="hover:underline">{ev.home} vs {ev.away}</Link> : `${ev.home} vs ${ev.away}`}
        </h3>
      </div>
      <div className="mt-auto space-y-2.5">
        <OutcomeHead />
        {two ? (
          <>
            {row(ev.homeMkt, ev.home, p.home, true, `Will the ${ev.home} beat the ${ev.away}?`, ev.homeImg)}
            {row(ev.homeMkt, ev.away, p.home === null ? null : 100 - p.home, false, `Will the ${ev.away} beat the ${ev.home}? (No on the home market)`, ev.awayImg)}
          </>
        ) : (
          <>
            {row(ev.homeMkt, ev.home, p.home, true, `Will ${ev.home} beat ${ev.away}?`, ev.homeImg)}
            {row(ev.drawMkt, 'Draw', p.draw, true, `Will ${ev.home} vs ${ev.away} end in a draw?`)}
            {row(ev.awayMkt, ev.away, p.away, true, `Will ${ev.away} beat ${ev.home}?`, ev.awayImg)}
          </>
        )}
      </div>
      <footer className="flex items-center justify-between border-t border-border pt-3 text-[12px] text-text-2">
        <span className="num">{compact(ev.volume)} tUSD vol{!two && total !== null && (
          <span title="Each outcome is its own market, so prices can add up to a little more or less than 100%. They opened at exactly 100%." className="ml-2 text-text-2">· {total}% total</span>
        )}</span>
        {ev.homeMkt && <Link to={`/m/${ev.homeMkt.id}`} className="font-medium text-text hover:text-brand">Match details</Link>}
      </footer>
    </article>
  )
}
