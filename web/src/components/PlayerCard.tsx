// Player shirts and the rows for every other bet on a match.
import clsx from 'clsx'
import { Link } from 'react-router-dom'
import { priceShort, SHORT_STATE } from '../lib/betCard'
import { chanceOf, kindOf, stateOf, type Bet, type Match } from '../lib/bets'
import { kitOf, surname, type Kit } from '../lib/shirt'
import type { BetPick } from './BetCard'

/** The back of the team's shirt in its own colours, with the name and, if given, the chance. */
export function Shirt({ kit: k, name, pct, size = 104 }: { kit: Kit; name: string; pct?: number | null; size?: number }) {
  const back = surname(name)
  return (
    <svg viewBox="0 0 200 176" width={size} height={size * 0.88} className="shrink-0" aria-hidden>
      <g stroke="#14294f" strokeOpacity=".28" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M52 26 14 62l24 30 18-14z" fill={k.sleeve} /><path d="M148 26l38 36-24 30-18-14z" fill={k.sleeve} />
        <path d="M52 26 80 13q20 11 40 0l28 13v138q-48 9-96 0z" fill={k.body} />
      </g>
      <path d="M80 13q20 11 40 0M53 157q47 9 94 0" fill="none" stroke={k.trim} strokeWidth="5" />
      <text x="100" y="54" textAnchor="middle" fontSize={Math.min(17, 128 / back.length)} fontWeight="700" fill={k.print}>{back}</text>
      {pct != null && <text x="100" y="118" textAnchor="middle" fontSize="50" fontWeight="800" fill={k.print} className="num">{pct}</text>}
    </svg>
  )
}

/** How many bookmakers are behind a player's price. */
const sourceOf = (b: Bet) => (b.books === undefined ? null : b.books === 0 ? 'Worked out from goal prices' : `${b.books} ${b.books === 1 ? 'bookmaker' : 'bookmakers'}`)

interface Shared { match: Match; bet: Bet; at: number; now: number; onPick: (p: BetPick) => void }

/** Yes and No side by side: same place, same size, everywhere. */
export function YesNo({ match, bet, at, now, onPick }: Shared) {
  const state = stateOf(match, bet, at, now)
  if (state !== 'open' || !bet.price) {
    return <span className={clsx('grid min-h-10 place-items-center rounded-lg px-3 text-center text-[13px] font-semibold', state === 'Yes' ? 'bg-yes-soft text-yes' : state === 'No' ? 'bg-no-soft text-no' : 'bg-bg text-text-2')}>{SHORT_STATE[state] || 'No price'}</span>
  }
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {([true, false] as const).map((yes) => {
        const { buy } = yes ? bet.price!.yes : bet.price!.no
        return (
          <button key={String(yes)} onClick={() => onPick({ match: match.id, pick: bet.pick, yes })} aria-label={`${yes ? 'Yes' : 'No'}, ${bet.question}, ${priceShort(buy)}`}
            className={clsx('num h-10 min-w-[74px] cursor-pointer max-[359px]:min-w-0 max-[359px]:px-1 whitespace-nowrap rounded-lg px-2 text-[13px] font-bold transition-colors min-[430px]:min-w-[78px]',
              yes ? 'bg-yes-soft text-yes hover:bg-yes hover:text-on-yes' : 'bg-no-soft text-no hover:bg-no hover:text-on-no')}>
            {yes ? 'Yes' : 'No'} {priceShort(buy)}
          </button>
        )
      })}
    </div>
  )
}

/** "To score", or with its line in basketball: "Over 24.5 points". */
function doesOf(b: Bet, m: Match): string {
  const line = /^(.*) (over [\d.]+ .*)$/.exec(b.label)?.[2]
  return m.league === 'NBA' && line ? line[0].toUpperCase() + line.slice(1) : kindOf(b, m.league)
}

/** `showMatch` for pages that mix matches. */
export function PlayerCard({ match: m, bet: b, at, now, onPick, showMatch = false }: Shared & { showMatch?: boolean }) {
  const pct = chanceOf(b), player = b.player!
  const last = showMatch ? `${m.home.short} v ${m.away.short}` : sourceOf(b)
  return (
    <article className="lift grid grid-cols-[84px_1fr] items-center gap-x-3 rounded-2xl border border-border bg-card p-3 min-[480px]:flex min-[480px]:flex-col min-[480px]:items-stretch min-[480px]:p-4">
      <div className="row-span-2 flex items-center justify-center self-stretch rounded-xl bg-bg py-2 min-[480px]:self-auto min-[480px]:py-3 [&>svg]:h-auto [&>svg]:w-[74px] min-[480px]:[&>svg]:w-[116px]">
        <Shirt kit={kitOf(m.league, m[player.team])} name={player.name} pct={pct} size={116} />
      </div>
      <div className="min-w-0 min-[480px]:mb-3 min-[480px]:mt-3">
        <h3 className="break-words text-[15px] font-semibold leading-snug"><Link to={`/match/${m.id}?bet=${b.pick}`} className="hover:underline">{player.name}</Link></h3>
        <p className="mt-0.5 text-[12.5px] text-text-2">{doesOf(b, m)}{pct !== null && ` · ${pct}% chance`}</p>
        {last && <p className="text-[12px] text-muted">{last}</p>}
      </div>
      <div className="mt-2 min-[480px]:mt-auto"><YesNo match={m} bet={b} at={at} now={now} onPick={onPick} /></div>
    </article>
  )
}

/** One line for goals, points, margins, half-time and corners. */
export function BetRow({ match: m, bet: b, at, now, onPick }: Shared) {
  const pct = chanceOf(b)
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-5 py-3 max-[359px]:grid-cols-1 md:px-4">
      <div className="min-w-0">
        <p className="break-words text-[14px] font-semibold leading-snug">{b.label}</p>
        {pct !== null && <p className="num text-[12px] text-text-2">{pct}% chance</p>}
      </div>
      <YesNo match={m} bet={b} at={at} now={now} onPick={onPick} />
    </li>
  )
}
