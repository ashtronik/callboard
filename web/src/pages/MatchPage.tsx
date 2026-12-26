// One match: who can win it, everything else that can be bet on, what you
// hold, how it is decided and what people did.
import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import clsx from 'clsx'
import { BetDialog, BetForm, type BetPick } from '../components/BetCard'
import { CantRead, StaleNote } from '../components/Fresh'
import { HeldCard } from '../components/HeldCard'
import { MatchActivity } from '../components/MatchActivity'
import { MatchBets } from '../components/MatchBets'
import { Crest, MatchStatus } from '../components/MatchCard'
import { Shirt } from '../components/PlayerCard'
import { ShareButton } from '../components/ShareButton'
import { Container } from '../components/ui'
import { priceText, sideNames, whyNot } from '../lib/betCard'
import { chanceOf, hasScore, kindOf, LEAGUE_NAMES, isPlayerBet, sidesOf, stateOf, type Bet, type BetState, type Match, type Team } from '../lib/bets'
import { contractLink } from '../lib/chain'
import { config } from '../lib/config'
import { sharesOn, titleOf } from '../lib/held'
import { rulesOf, sourceText } from '../lib/rules'
import { shortAddr } from '../lib/format'
import { kitOf } from '../lib/shirt'
import { useHeld, useMatch, useNow } from '../lib/useMatch'
import { useWide } from '../lib/useWide'
import { useApp } from '../state'

/** Nothing can be bought or sold on this bet any more, so there is no form to fill in. */
const OVER: BetState[] = ['closed', 'closing', 'waiting', 'off', 'Yes', 'No', 'Void']

export function MatchPage() {
  const { id = '' } = useParams()
  // Another match starts from nothing: no price or half-filled form of the last one.
  return <MatchView key={id} id={id} />
}

function MatchView({ id }: { id: string }) {
  const { address } = useApp()
  const { held, down, changed } = useHeld(address)
  const wide = useWide()
  const [params, setParams] = useSearchParams()
  const asked = params.get('bet'), sell = params.get('sell')
  const mine = held?.filter((h) => h.match === id) ?? []
  const fresh = useMatch(id, undefined, true, [...(asked ? [asked] : []), 'home', ...mine.filter((h) => h.holding.yes > 0n || h.holding.no > 0n).flatMap((h) => h.pick ?? [])])
  const { match, at, problem } = fresh
  const now = useNow() + fresh.ahead
  /** The side somebody chose. Until then a decided match shows who won. */
  const [side, setYes] = useState<boolean | null>(sell ? sell !== 'no' : null)
  const [pick, setPick] = useState<BetPick | null>(null)
  /** Counts finished bets: each one empties the form and reads the activity again. */
  const [placed, setPlaced] = useState(0)

  // Choosing a bet further down the page brings its card back into view.
  const top = useRef(null as HTMLDivElement | null), last = useRef(asked)
  useEffect(() => {
    if (last.current === asked) return
    last.current = asked
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [asked])

  if (!match) {
    return (
      <Container className="py-6">
        {problem === 'missing' ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center">
            <h1 className="text-[20px] font-semibold">There is no such match</h1>
            <p className="mt-1 text-text-2">The link may be wrong or cut off.</p>
            <Link to="/sports" className="mt-3 inline-block py-2 font-semibold text-brand hover:underline">See all matches</Link>
          </div>
        ) : problem ? <CantRead what="This match" /> : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]" role="status" aria-label="Loading the match">
            <div className="space-y-6">{['h-44', 'h-20', 'h-52'].map((h) => <div key={h} className={clsx('animate-pulse rounded-xl border border-border bg-card', h)} />)}</div>
            <div className="hidden h-96 animate-pulse rounded-xl border border-border bg-card lg:block" />
          </div>
        )}
      </Container>
    )
  }

  const wanted = asked ? match.bets.find((b) => b.pick === asked) : undefined
  // A player bet in the link arrives a moment after the match.
  const coming = !!asked && !wanted && isPlayerBet({ pick: asked }) && fresh.players === 'loading'
  const sides = sidesOf(match), first = sides.find((s) => s.bet.status === (s.yes ? 'Yes' : 'No')) ?? sides[0]
  const bet = wanted ?? first?.bet ?? match.bets[0]
  const yes = side ?? (first && bet === first.bet ? first.yes : true)
  const choose = (next: string, yes: boolean) => {
    setYes(yes)
    setParams((p) => { p.set('bet', next); p.delete('sell'); return p }, { replace: true })
  }
  const done = () => { changed(); setPlaced((n) => n + 1) }

  // "Sell" links from other pages open the sell form once the shares are known.
  const selling = !pick && bet && wanted && (sell === 'yes' || sell === 'no') ? { match: match.id, pick: bet.pick, yes: sell === 'yes', sell: true } : null
  const have = selling && sharesOn(held, match.id, selling.pick)
  const open = pick ?? (selling && have && (selling.yes ? have.yes : have.no) > 0n ? selling : null)
  const close = () => { setPick(null); if (sell) setParams((p) => { p.delete('sell'); return p }, { replace: true }) }

  const state = bet && stateOf(match, bet, fresh.atOf(bet.pick), now)
  const trade = bet && state && !coming && (
    <section aria-label="Your bet" className="rounded-xl border border-border bg-surface p-5 md:p-4">
      {OVER.includes(state) ? (
        <><h2 className="font-semibold">Betting is closed</h2><p role="status" className="mt-1 text-[14px] text-text-2">{whyNot(state, match, bet.pick)}</p></>
      ) : (
        <>
          <h2 className="mb-3 font-semibold">Your bet</h2>
          <BetForm key={`${bet.pick} ${placed}`} match={match} bet={bet} fresh={fresh} yes={yes} onYes={setYes} owned={sharesOn(held, match.id, bet.pick)} onDone={done} />
        </>
      )}
    </section>
  )
  const holding = address && <HeldCard held={mine} down={down && !held} match={match} atOf={fresh.atOf} now={now} onSell={(p, y) => setPick({ match: match.id, pick: p, yes: y, sell: true })} />

  return (
    <div className="page-in">
      <Container className="grid grid-cols-[minmax(0,1fr)] gap-6 py-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <StaleNote problem={problem} at={at} now={now} />
          <MatchHeader match={match} at={at} now={now} chosen={bet && !coming ? { pick: bet.pick, yes } : null} onChoose={choose} />
          <div ref={top} className="scroll-mt-32 md:scroll-mt-20">
            {coming ? <div className="h-44 animate-pulse rounded-xl border border-border bg-card" role="status" aria-label="Loading the bet" />
              : bet && state ? (
                <>
                  {asked && !wanted && <p role="status" className="mb-4 rounded-xl border border-border bg-card px-4 py-3 text-[14px] text-text-2">That bet is not offered right now. Here is who can win.</p>}
                  <BetHead match={match} bet={bet} yes={yes} />
                  <Outcomes match={match} bet={bet} state={state} />
                </>
              ) : <NoBets match={match} />}
          </div>
          {/* On small screens the form comes right after the prices. */}
          {!wide && trade}
          {!wide && holding}
          <MatchBets match={match} at={at} now={now} players={fresh.players} onPick={setPick} />
          {bet && !coming && <About match={match} bet={bet} />}
          <MatchActivity match={match} now={now} again={placed} />
        </div>
        {wide && <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">{trade}{holding}</aside>}
      </Container>
      {open && <BetDialog key={`${open.pick} ${open.yes}`} pick={open} seed={{ match, at, ahead: fresh.ahead }} owned={sharesOn(held, match.id, open.pick)} onClose={close} onDone={done} />}
    </div>
  )
}

/** The two teams, the score, and who can win as tabs. */
function MatchHeader({ match: m, at, now, chosen, onChoose }: { match: Match; at: number; now: number; chosen: { pick: string; yes: boolean } | null; onChoose: (pick: string, yes: boolean) => void }) {
  const sides = sidesOf(m), scored = hasScore(m)
  const team = (t: Team, right = false) => (
    <div className={clsx('flex min-w-0 items-center gap-3', right && 'md:flex-row-reverse md:text-right')}>
      <Crest src={t.logo} name={t.name} size={40} />
      <span className="min-w-0 flex-1 text-balance break-words text-[18px] font-semibold leading-tight md:text-[22px]">{t.name}</span>
      {scored && <span className="num text-[24px] font-bold leading-none md:hidden">{t.score}</span>}
    </div>
  )
  return (
    <section aria-label="Match" className="overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 pt-4 text-[12px] text-text-2">
        <Link to={`/sports?league=${m.league}`} className="-my-2 py-2 font-medium hover:text-text hover:underline">{LEAGUE_NAMES[m.league]}</Link>
        <MatchStatus match={m} now={now} />
      </div>
      <div className="grid gap-3 px-5 py-5 md:grid-cols-[1fr_auto_1fr] md:items-center">
        {team(m.home)}
        <span className="hidden md:block">{scored ? <span className="num whitespace-nowrap text-[30px] font-bold leading-none">{m.home.score} – {m.away.score}</span> : <span className="text-[13px] text-muted">v</span>}</span>
        {team(m.away, true)}
      </div>
      {sides.length > 1 && (
        <div className="grid border-t border-border" style={{ gridTemplateColumns: `repeat(${sides.length}, minmax(0, 1fr))` }} role="group" aria-label="Who wins">
          {sides.map(({ bet, yes, name }) => {
            const pct = chanceOf(bet, yes), state = stateOf(m, bet, at, now), on = chosen?.pick === bet.pick && (sides.every((s) => s.bet !== bet || s.yes === yes) || chosen.yes === yes)
            const decided = state === 'Yes' || state === 'No', won = decided && (state === 'Yes') === yes
            return (
              <button key={name} type="button" aria-pressed={on} onClick={() => onChoose(bet.pick, yes)}
                className={clsx('flex cursor-pointer flex-col items-center justify-between gap-0.5 border-r border-border px-1 py-3 text-[13px] transition-colors last:border-r-0', on ? 'bg-brand-soft text-brand' : 'text-text-2 hover:bg-bg hover:text-text')}>
                <span className="max-w-full break-words text-center leading-tight">{name}</span>
                {won ? <span className="rounded bg-yes px-1.5 text-[12px] font-bold text-on-yes">Won</span> : <span className="num text-[18px] font-bold text-text">{pct === null ? '–' : `${pct}%`}</span>}
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

function BetHead({ match: m, bet, yes }: { match: Match; bet: Bet; yes: boolean }) {
  const title = titleOf(bet.question, m, bet.pick, yes).replace(/^No: /, '')
  return (
    <div className="mb-4">
      <div className="mb-1 flex items-center justify-between gap-4">
        <p className="text-[13px] font-medium text-text-2">{bet.group === 'Result' ? 'Who wins' : isPlayerBet(bet) ? kindOf(bet, m.league) : bet.group}</p>
        <ShareButton title={title} path={`/match/${m.id}?bet=${bet.pick}`} className="min-h-9 shrink-0 cursor-pointer border border-border bg-surface text-text hover:bg-elevated" />
      </div>
      <div className="flex items-center gap-4">
        {bet.player && <Shirt kit={kitOf(m.league, m[bet.player.team])} name={bet.player.name} size={64} />}
        <h1 className="display min-w-0 break-words text-[24px] min-[400px]:text-[26px] md:text-[32px]">{title}</h1>
      </div>
    </div>
  )
}

/** The chance and the two prices of each side, or how it ended. */
function Outcomes({ match: m, bet, state }: { match: Match; bet: Bet; state: BetState }) {
  const names = sideNames(m, bet), decided = state === 'Yes' || state === 'No'
  if (!bet.price && !decided) {
    return <p role="status" className="rounded-xl border border-border bg-surface px-5 py-4 text-[14px] text-text-2 md:px-4">{whyNot(state, m, bet.pick)}</p>
  }
  return (
    <section aria-label="Outcomes" className="rounded-xl border border-border bg-surface p-5 max-[359px]:p-3 md:p-4">
      <div className="grid grid-cols-2 gap-3">
        {([true, false] as const).map((yes) => {
          const side = bet.price && (yes ? bet.price.yes : bet.price.no), won = decided && (state === 'Yes') === yes
          return (
            <div key={String(yes)} className={clsx('rounded-xl px-3 py-3 ring-1 ring-inset min-[400px]:px-4', decided && !won ? 'bg-bg ring-border' : yes ? 'bg-yes-soft ring-yes/35' : 'bg-no-soft ring-no/35')}>
              <p className={clsx('break-words text-[14px] font-semibold', decided && !won ? 'text-text-2' : yes ? 'text-yes' : 'text-no')}>{names[yes ? 0 : 1]}</p>
              {decided ? <p className={clsx('mt-1 text-[20px] font-bold leading-tight', !won && 'text-text-2')}>{won ? 'Won' : 'Lost'}</p> : (
                <>
                  <p className={clsx('num mt-1 text-[28px] font-bold leading-none md:text-[32px]', yes ? 'text-yes' : 'text-no')}>{chanceOf(bet, yes)}%</p>
                  {!OVER.includes(state) && <p className="num mt-2 text-[13px] text-text-2">{priceText(side!.buy)} to buy<br />{priceText(side!.sell)} to sell</p>}
                </>
              )}
            </div>
          )
        })}
      </div>
      <p className="mt-3 text-[13px] text-text-2">
        {decided ? 'Each share of the side that won pays 1 tUSD.' : 'The big number is the chance. A share pays 1 tUSD if it happens and nothing if it doesn’t.'}
      </p>
    </section>
  )
}

function NoBets({ match: m }: { match: Match }) {
  const what = m.league === 'NBA' ? 'game' : 'match'
  return (
    <>
      <h1 className="display mb-4 break-words text-[24px] min-[400px]:text-[26px] md:text-[32px]">{m.home.short} v {m.away.short}</h1>
      <p role="status" className="rounded-xl border border-border bg-surface px-5 py-4 text-[14px] text-text-2 md:px-4">
        {m.state === 'post' ? (m.finished ? `This ${what} is over, so betting on it is closed.` : `This ${what} was called off.`)
          : m.pricesDown ? "Prices can't be read right now. We keep trying." : `There are no real prices for this ${what} yet. They usually come a few days before it starts.`}
      </p>
    </>
  )
}

/** Where the price comes from, and how the bet is decided and paid. */
function About({ match: m, bet }: { match: Match; bet: Bet }) {
  const source = sourceText(bet)
  return (
    <>
      {source && (
        <section className="rounded-xl border border-border bg-card p-5 md:p-4">
          <h2 className="mb-1 font-semibold">Where this price comes from</h2>
          <p className="text-[14px] text-text-2">{source}</p>
        </section>
      )}
      <section className="rounded-xl border border-border bg-card p-5 md:p-4">
        <h2 className="mb-2 font-semibold">How it is decided and paid</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed marker:text-muted">{rulesOf(bet, m.league).map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="mt-3 text-[13px] text-text-2">
          {bet.id === null ? 'This bet is written to Stellar when the first person buys it, on ' : `Bet ${bet.id} on `}
          <a className="underline hover:text-text" href={contractLink(config.liveId)} target="_blank" rel="noreferrer">contract {shortAddr(config.liveId)}</a>.
        </p>
      </section>
    </>
  )
}
