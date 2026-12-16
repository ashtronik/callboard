import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { outcomeOf, type Market } from '../lib/chain'
import { LEAGUES, eventPrices, isTwoWay, type MatchEvent } from '../lib/groups'
import { compact } from '../lib/format'

export function Crest({ src, name, size = 36 }: { src: string; name: string; size?: number }) {
  if (src) return <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 object-contain" style={{ width: size, height: size }} />
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase()
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-sports/10 text-[11px] font-bold text-sports" style={{ width: size, height: size }} aria-hidden>
      {initials}
    </span>
  )
}

function kickoffLabel(sec: number) {
  const d = new Date(sec * 1000)
  const diff = sec - Date.now() / 1000
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  if (diff <= 0) return 'Started'
  if (diff < 86400 && d.getDate() === new Date().getDate()) return `Today ${time}`
  return `${d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`
}

function OutcomeButton({ m, label, price, tone }: { m?: Market; label: string; price: number | null; tone: 'home' | 'draw' | 'away' }) {
  if (!m || price === null) return <span className="rounded-lg bg-chalk py-2 text-center text-xs text-ink-soft">–</span>
  const won = outcomeOf(m) === 'Yes'
  const styles = {
    home: 'bg-sports/10 text-sports hover:bg-sports hover:text-paper',
    draw: 'bg-draw-soft text-ink-soft hover:bg-draw hover:text-paper',
    away: 'bg-culture/10 text-culture hover:bg-culture hover:text-paper',
  }[tone]
  return (
    <Link to={`/m/${m.id}`} className={clsx('flex flex-col items-center rounded-lg px-2 py-2 transition-colors', styles, won && 'ring-2 ring-yes')}>
      <span className="max-w-full truncate text-[11px] font-medium opacity-80">{label}</span>
      <span className="num text-lg font-bold">{price}%</span>
    </Link>
  )
}

export function MatchCard({ ev }: { ev: MatchEvent }) {
  const p = eventPrices(ev)
  const league = LEAGUES[ev.league]
  const two = isTwoWay(ev)
  return (
    <article className="flex flex-col gap-3 rounded-2xl bg-paper p-4 shadow-[0_1px_0_#dfe2f1,0_8px_24px_-12px_rgba(18,21,58,.18)]">
      <header className="flex items-center justify-between text-xs">
        <span className="rounded-full px-2 py-0.5 font-semibold text-paper" style={{ background: league?.color ?? '#2f6bff' }}>{league?.name ?? ev.league}</span>
        <span className="text-ink-soft">{ev.resolved ? 'Full time' : kickoffLabel(ev.kickoff)}</span>
      </header>
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
          <Crest src={ev.homeImg} name={ev.home} size={40} />
          <span className="line-clamp-2 text-sm font-semibold leading-tight">{ev.home}</span>
        </div>
        <span className="mt-3 text-xs font-semibold text-ink-soft">vs</span>
        <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
          <Crest src={ev.awayImg} name={ev.away} size={40} />
          <span className="line-clamp-2 text-sm font-semibold leading-tight">{ev.away}</span>
        </div>
      </div>
      {two ? (
        <div className="grid grid-cols-2 gap-2">
          <OutcomeButton m={ev.homeMkt} label={`${ev.home} win`} price={p.home} tone="home" />
          <OutcomeButton m={ev.homeMkt} label={`${ev.away} win`} price={p.home === null ? null : 100 - p.home} tone="away" />
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <OutcomeButton m={ev.homeMkt} label={ev.home} price={p.home} tone="home" />
          <OutcomeButton m={ev.drawMkt} label="Draw" price={p.draw} tone="draw" />
          <OutcomeButton m={ev.awayMkt} label={ev.away} price={p.away} tone="away" />
        </div>
      )}
      <footer className="text-xs text-ink-soft"><span className="num">{compact(ev.volume)}</span> tUSD traded</footer>
    </article>
  )
}
