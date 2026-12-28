// Buying or selling one bet on a match, at the real price of that moment.
import { useEffect, useId, useRef, useState } from 'react'
import clsx from 'clsx'
import { Link } from 'react-router-dom'
import { isTwoWay } from '../lib/liveRules'
import { ApiError } from '../lib/account'
import { accountOnly, dealOf, moved, priceShort, priceText, readAmount, sideNames, waitingText, whyNot } from '../lib/betCard'
import { isPlayerBet, stateOf, type Bet, type Match } from '../lib/bets'
import { tusdDown } from '../lib/format'
import { titleOf } from '../lib/held'
import { kitOf } from '../lib/shirt'
import { useMatch, useNow, type Fresh, type Seed } from '../lib/useMatch'
import { useApp } from '../state'
import { Dialog } from './Dialog'
import { Crest } from './MatchCard'
import { Shirt } from './PlayerCard'
import { Typed } from './QuickTrade'

export interface BetPick {
  match: string
  pick: string
  yes: boolean
  /** Open on selling. */
  sell?: boolean
  amount?: string
  /** What was typed to get here. */
  said?: string
}
export interface Owned { yes: bigint; no: bigint; id?: bigint }

/** The pop-up. `seed` is what the page already knows, so the price is there at once. */
export function BetDialog({ pick, seed, owned, onClose, onDone }: { pick: BetPick; seed?: Seed; owned?: Owned; onClose: () => void; onDone?: () => void }) {
  const fresh = useMatch(pick.match, seed, isPlayerBet(pick), [pick.pick])
  const { match } = fresh
  const bet = match?.bets.find((b) => b.pick === pick.pick)
  const [yes, setYes] = useState(pick.yes)
  if (!match || !bet) {
    // Player bets arrive a moment after the match.
    const waiting = !fresh.problem && (!match || fresh.players === 'loading')
    return (
      <Dialog title={waiting ? 'Getting the price' : 'This bet is not available'} onClose={onClose}>
        {waiting ? <div className="h-56 animate-pulse rounded-xl bg-elevated" aria-hidden />
          : <p className="text-[14px] text-text-2">{fresh.problem === 'down' || fresh.players === 'down' ? "Prices can't be read right now. We keep trying." : 'No such bet is offered on this match.'}</p>}
      </Dialog>
    )
  }
  const team = bet.pick === 'home' ? (isTwoWay(match.league) && !yes ? match.away : match.home) : bet.pick === 'away' ? match.away : null
  return (
    <Dialog title={titleOf(bet.question, match, bet.pick, yes).replace(/^No: /, '')} onClose={onClose}
      lead={bet.player ? <Shirt kit={kitOf(match.league, match[bet.player.team])} name={bet.player.name} size={48} /> : team && <Crest src={team.logo} name={team.name} size={40} />}
      sub={<Link to={`/match/${match.id}`} onClick={onClose} className="hover:text-text hover:underline">{match.home.short} v {match.away.short}</Link>}>
      {pick.said && <Typed said={pick.said} />}
      <BetForm match={match} bet={bet} fresh={fresh} yes={yes} onYes={setYes} owned={owned} startSelling={pick.sell} amount={pick.amount}
        onDone={() => { onDone?.(); onClose() }} />
    </Dialog>
  )
}

/** Seconds since `since`, for the wait while a bet is on its way. */
const secondsSince = (since: number, now: number) => Math.max(0, Math.floor((now - since) / 1000))

export function BetForm({ match, bet, fresh, yes, onYes, owned = { yes: 0n, no: 0n }, startSelling = false, amount = '25', onDone }: {
  match: Match; bet: Bet; fresh: Pick<Fresh, 'atOf' | 'ahead' | 'reload'>; yes: boolean; onYes: (yes: boolean) => void
  owned?: Owned; startSelling?: boolean; amount?: string; onDone: () => void
}) {
  const { address, balance, busy, tradingWith, me, setTradingWith, openSignIn, faucet, bet: place, toast } = useApp()
  const clock = useNow()
  const now = clock + fresh.ahead, at = fresh.atOf(bet.pick)
  const owns = owned.yes > 0n || owned.no > 0n
  const [selling, setSelling] = useState(startSelling && owns)
  const [text, setText] = useState(amount)
  // "All" sells exactly what is held; the box shows it rounded down.
  const [all, setAll] = useState(selling)
  const [pressedAt, setPressedAt] = useState<number | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  // The server's own newer price after it refused an old one, until the page has caught up.
  const [told, setTold] = useState<{ price: bigint; at: number; yes: boolean; selling: boolean } | null>(null)
  const alive = useRef(true)
  // Two presses can come before the page has drawn the first one.
  const pressed = useRef(false)
  // The match page has this form in its side column and can open the pop-up over it.
  const field = useId()
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const buy = !selling
  const have = yes ? owned.yes : owned.no
  const side = bet.price && (yes ? bet.price.yes : bet.price.no)
  const listed = side && (buy ? side.buy : side.sell)
  const price = told && told.at > at && told.yes === yes && told.selling === selling ? told.price : listed

  // Say when the price changes under somebody's eyes, and hold the button for a moment if it got worse.
  const watching = `${buy}|${yes}`
  const [shown, setShown] = useState({ watching, price })
  const [note, setNote] = useState<{ text: string; worse: boolean; at: number } | null>(null)
  if (shown.watching !== watching) {
    setShown({ watching, price })
    setNote(null)
  } else if (price !== shown.price) {
    const change = price && shown.price ? moved(shown.price, price, buy) : null
    if (change) { setShown({ watching, price }); setNote({ ...change, at: clock }) } else if (!shown.price) setShown({ watching, price })
  }
  const holding = !!note?.worse && clock - note.at < 1_500

  const state = stateOf(match, bet, at, now)
  const closed = whyNot(state, match, bet.pick)
  const read = all && selling ? { ok: true as const, units: have } : readAmount(text, buy, buy ? balance : have)
  const live = accountOnly(match, bet, now)
  const outside = live && !!address && tradingWith !== 'app'
  const deal = read.ok && price ? dealOf(read.units, buy, price, live) : null
  const [yesName, noName] = sideNames(match, bet)
  const name = yes ? yesName : noName
  const title = titleOf(bet.question, match, bet.pick, yes)
  const placing = pressedAt !== null
  const waited = placing ? secondsSince(pressedAt, clock) : 0

  const errorBox = useRef<HTMLDivElement>(null)
  useEffect(() => { if (error) errorBox.current?.scrollIntoView({ block: 'nearest' }) }, [error])

  const change = (f: () => void) => { setError(null); f() }
  const pickMode = (sell: boolean) => change(() => {
    setSelling(sell)
    setAll(sell)
    if (sell && !have) onYes(!yes)
    if (!sell) setText(amount)
  })

  const press = async () => {
    if (!address) { openSignIn(); return }
    if (!read.ok || !price || pressed.current) return
    pressed.current = true
    setError(null)
    setNote(null)
    setPressedAt(Date.now())
    // Right after a first purchase the match doesn't know the bet's number yet; the shares do.
    const r = await place({ match: match.id, pick: bet.pick, bet: owned.id ?? bet.id ?? undefined, buy, yes, qty: read.units, seen: price, ahead: fresh.ahead }, title)
    pressed.current = false
    const failed = r instanceof ApiError
    if (!alive.current) {
      if (failed) toast({ kind: 'err', text: `${title}: ${r.message}` })
      return
    }
    setPressedAt(null)
    if (!failed) { onDone(); return }
    setError(r)
    if (r.price !== undefined) {
      setTold({ price: r.price, at: Date.now() + fresh.ahead, yes, selling })
      setShown({ watching, price: r.price })
    }
    fresh.reload()
  }

  const label = placing ? `${buy ? 'Placing your bet' : 'Selling'}, ${waited} s`
    : busy ? 'One moment'
    : closed ? (state === 'updating' ? 'Prices are updating' : 'Not open right now')
    : !address ? 'Sign in to bet'
    : `${buy ? 'Buy' : 'Sell'} ${name} at ${price ? priceText(price) : ''}`
  const off = placing || !!busy || !!closed || outside || holding || (!!address && (!read.ok || !deal || deal.get <= 0n))

  return (
    <div>
      {owns && (
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-elevated p-1" role="group" aria-label="Buy or sell">
          {[false, true].map((s) => (
            <button key={String(s)} aria-pressed={selling === s} disabled={placing} onClick={() => pickMode(s)}
              className={clsx('min-h-9 cursor-pointer rounded-md text-[14px] font-semibold disabled:cursor-default', selling === s ? 'bg-surface text-text shadow-sm' : 'text-text-2 hover:text-text')}>{s ? 'Sell' : 'Buy'}</button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2" role="group" aria-label={buy ? 'What you think' : 'Which shares'}>
        {[true, false].map((y) => {
          const p = bet.price && (y ? bet.price.yes : bet.price.no), on = yes === y
          const none = selling && !(y ? owned.yes : owned.no)
          const cost = on ? price : p && (buy ? p.buy : p.sell)
          return (
            <button key={String(y)} aria-pressed={on} disabled={placing || none} onClick={() => change(() => { onYes(y); if (selling) setAll(true) })}
              className={clsx('flex min-h-12 cursor-pointer flex-wrap items-center justify-center gap-x-1.5 rounded-xl border px-2 py-2 text-[14px] font-bold leading-tight transition-colors disabled:cursor-default',
                none && 'opacity-45',
                on ? (y ? 'border-yes bg-yes text-on-yes' : 'border-no bg-no text-on-no') : y ? 'border-transparent bg-yes-soft text-yes hover:border-yes' : 'border-transparent bg-no-soft text-no hover:border-no')}>
              <span className="min-w-0 break-words">{y ? yesName : noName}</span>{cost != null && <span className="num">{priceShort(cost)}</span>}
            </button>
          )
        })}
      </div>

      {closed && <p role="status" className="mt-4 rounded-lg bg-bg px-3 py-2.5 text-[14px] text-text-2">{closed}</p>}

      <label className="mt-4 block text-[14px] font-medium" htmlFor={field}>{buy ? 'Amount in tUSD' : 'Shares to sell'}</label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input id={field} inputMode="decimal" autoComplete="off" disabled={placing} aria-describedby={`${field}-note`}
          value={selling && all ? tusdDown(have) : text} onChange={(e) => change(() => { setAll(false); setText(e.target.value.slice(0, 20)) })}
          className="num h-11 min-w-[110px] flex-1 rounded-lg border border-border bg-surface px-3 text-[18px] font-semibold focus:border-brand focus:outline-none" />
        {(buy ? [10, 50, 100] : [50, 100]).map((v) => (
          <button key={v} type="button" disabled={placing}
            onClick={() => change(() => { if (buy) setText(String(v)); else if (v === 100) setAll(true); else { setAll(false); setText(tusdDown((have * BigInt(v)) / 100n).replaceAll(',', '')) } })}
            className="num h-11 min-w-11 cursor-pointer rounded-lg border border-border px-2.5 text-[14px] font-medium text-text-2 hover:border-border-hover hover:text-text">{buy ? v : v === 100 ? 'All' : 'Half'}</button>
        ))}
      </div>
      <p id={`${field}-note`} className={clsx('mt-1.5 text-[13px]', !read.ok && read.why ? 'text-no' : 'text-text-2')} role={!read.ok && read.why ? 'alert' : undefined}>
        {!read.ok && read.why ? read.why : buy ? <>{balance !== null && address && `You have ${tusdDown(balance)} tUSD. `}Up to 100 tUSD a bet.</> : `You have ${tusdDown(have)} shares.`}
      </p>
      {!read.ok && read.short && buy && tradingWith !== 'app' && (
        <button type="button" onClick={() => faucet()} disabled={!!busy} className="mt-2 h-10 cursor-pointer rounded-lg bg-brand-soft px-3 text-[13px] font-semibold text-brand disabled:opacity-50">Get 1,000 tUSD</button>
      )}

      <dl className="mt-4 space-y-1.5 border-t border-border pt-4 text-[14px]">
        <Line name="Price of a share">{price ? priceText(price) : '–'}</Line>
        {buy ? (
          <>
            <Line name="Shares you get">{deal ? tusdDown(deal.get) : '–'}</Line>
            <Line name={name === yesName && yesName === 'Yes' ? 'Paid to you if it happens' : name === 'No' ? "Paid to you if it doesn't happen" : `Paid to you if ${name} win`} strong>{deal ? `${tusdDown(deal.get)} tUSD` : '–'}</Line>
          </>
        ) : <Line name="You receive" strong>{deal ? `${tusdDown(deal.get)} tUSD` : '–'}</Line>}
        <Line name="Fee, already counted">2%</Line>
      </dl>
      {deal && deal.least < deal.get && (
        <p className="mt-2 text-[13px] text-text-2">
          Prices move. You get at least {tusdDown(deal.least)} {buy ? 'shares' : 'tUSD'}, or nothing is {buy ? 'bought' : 'sold'}.
        </p>
      )}

      {note && !error && <p role="status" className="mt-3 rounded-lg bg-brand-soft px-3 py-2 text-[14px] font-medium text-brand">{note.text}</p>}
      {outside && !closed && (
        <div role="status" className="mt-3 rounded-lg bg-bg px-3 py-2.5 text-[14px] text-text-2">
          <p>{buy ? 'During a match, bets are placed from a Callboard account.' : 'During a match, only shares in a Callboard account can be sold. These are paid by themselves after the result.'}</p>
          {buy && <button type="button" onClick={() => (me ? setTradingWith('app') : openSignIn())} className="mt-1 min-h-9 cursor-pointer font-semibold text-brand hover:underline">{me ? 'Use my Callboard account' : 'Sign in with Google'}</button>}
        </div>
      )}
      <div ref={errorBox}>
        {error && <p role="alert" className="mt-3 rounded-lg bg-no-soft px-3 py-2 text-[14px] font-medium text-no">{error.message}</p>}
      </div>

      <button type="button" onClick={press} disabled={off} aria-busy={placing}
        className={clsx('num mt-4 min-h-12 w-full cursor-pointer rounded-xl px-3 py-3 text-[15px] font-bold leading-snug transition-[filter,transform] active:scale-[.98] disabled:cursor-default disabled:active:scale-100',
          placing || !off ? '' : 'opacity-50', !address && !closed ? 'bg-brand-strong text-white hover:bg-brand-hover' : yes ? 'bg-yes text-on-yes hover:brightness-95' : 'bg-no text-on-no hover:brightness-95')}>
        {label}
      </button>
      {placing && <p role="status" className="mt-2 text-center text-[13px] text-text-2">{waitingText(waited, buy)}</p>}
    </div>
  )
}

function Line({ name, strong, children }: { name: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="min-w-0 text-text-2">{name}</dt>
      <dd className={clsx('num shrink-0 text-right', strong ? 'font-bold' : 'font-medium')}>{children}</dd>
    </div>
  )
}
