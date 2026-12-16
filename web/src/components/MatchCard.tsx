import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { outcomeOf, type Market } from '../lib/chain'
import { LEAGUES, eventPrices, isTwoWay, type MatchEvent } from '../lib/groups'
import { compact } from '../lib/format'
import { useApp } from '../state'
import type { Pick } from './QuickTrade'
import { CategoryTag, Status } from './ui'

export function Crest({ src, name, size = 28 }: { src: string; name: string; size?: number }) {
  if (src) return <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 object-contain" style={{ width: size, height: size }} />
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase()
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-elevated text-[10px] font-semibold text-text-2" style={{ width: size, height: size }} aria-hidden>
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

/** One outcome as a row: who, probability, and the price to buy it. */
function OutcomeRow({ m, label, crest, price, yes = true, onPick, pickTitle }: {
  m?: Market; label: string; crest?: { src: string; name: string }; price: number | null; yes?: boolean
  onPick?: (p: Pick) => void; pickTitle: string
}) {
  if (!m || price === null) return null
  const won = outcomeOf(m) === (yes ? 'Yes' : 'No')
  const open = !outcomeOf(m)
  return (
    <div className="flex items-center gap-3">
      {crest ? <Crest src={crest.src} name={crest.name} /> : <span className="w-7 shrink-0 text-center text-[12px] text-muted">=</span>}
      <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{label}</span>
      <span className={clsx('num w-11 text-right text-[15px] font-semibold', won && 'text-yes')}>{price}%</span>
      {open && onPick ? (
        <button type="button" onClick={() => onPick({ m, yes, title: pickTitle, crest: crest?.src })}
          className="num w-16 rounded-md bg-yes-soft py-1.5 text-center text-[12px] font-semibold text-yes transition-colors hover:bg-yes/20">
          {price}¢
        </button>
      ) : <span className="w-16" />}
    </div>
  )
}

export function MatchCard({ ev, onPick }: { ev: MatchEvent; onPick?: (p: Pick) => void }) {
  const { now } = useApp()
  const p = eventPrices(ev)
  const league = LEAGUES[ev.league]
  const two = isTwoWay(ev)
  return (
    <article className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-border-hover">
      <header className="flex items-center justify-between gap-2">
        <CategoryTag>{league?.name ?? ev.league}</CategoryTag>
        {ev.resolved ? <Status>Full time</Status> : <span className="text-[12px] text-text-2">{kickoffLabel(ev.kickoff, now)}</span>}
      </header>
      <h3 className="text-[15px] font-semibold leading-snug md:text-[16px]">{ev.home} vs {ev.away}</h3>
      <div className="space-y-2.5">
        {two ? (
          <>
            <OutcomeRow m={ev.homeMkt} label={ev.home} crest={{ src: ev.homeImg, name: ev.home }} price={p.home} onPick={onPick} pickTitle={`${ev.home} beat the ${ev.away}`} />
            <OutcomeRow m={ev.homeMkt} label={ev.away} crest={{ src: ev.awayImg, name: ev.away }} price={p.home === null ? null : 100 - p.home} yes={false} onPick={onPick} pickTitle={`${ev.away} beat the ${ev.home} (No on the home market)`} />
          </>
        ) : (
          <>
            <OutcomeRow m={ev.homeMkt} label={ev.home} crest={{ src: ev.homeImg, name: ev.home }} price={p.home} onPick={onPick} pickTitle={`${ev.home} win vs ${ev.away}`} />
            <OutcomeRow m={ev.drawMkt} label="Draw" price={p.draw} onPick={onPick} pickTitle={`${ev.home} vs ${ev.away} ends in a draw`} />
            <OutcomeRow m={ev.awayMkt} label={ev.away} crest={{ src: ev.awayImg, name: ev.away }} price={p.away} onPick={onPick} pickTitle={`${ev.away} win at ${ev.home}`} />
          </>
        )}
      </div>
      <footer className="flex items-center justify-between border-t border-border pt-3 text-[12px] text-text-2">
        <span className="num">{compact(ev.volume)} tUSD traded</span>
        {ev.homeMkt && <Link to={`/m/${ev.homeMkt.id}`} className="font-medium text-text hover:underline">Match details</Link>}
      </footer>
    </article>
  )
}
