// What an account is worth, every bet it holds and how the finished ones ended.
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { BetDialog, type BetPick } from '../components/BetCard'
import { StaleNote } from '../components/Fresh'
import { LineText } from '../components/HeldCard'
import { Crest } from '../components/MatchCard'
import { Shirt } from '../components/PlayerCard'
import { Container, PageTitle, buttonPrimary } from '../components/ui'
import { priceText, sideNames } from '../lib/betCard'
import { isPlayerBet, type Match } from '../lib/bets'
import { callboard, outcomeOf, priceYesBps, type Market } from '../lib/chain'
import { tusd, tusdDown, tusdSigned as signed } from '../lib/format'
import { crestFor, displayQuestion, outcomeKind } from '../lib/groups'
import { sharesOn } from '../lib/held'
import { biggerSide, changeOf, portfolioOf, type HeldBet } from '../lib/portfolio'
import { usePositions, useRecentTrades, valueOf, type PositionRow } from '../lib/recent'
import { kitOf } from '../lib/shirt'
import { useHeld, useRows } from '../lib/useMatch'
import { useApp } from '../state'

/** Finished bets shown before "Show all". */
const FIRST = 8

export function Portfolio() {
  const { address, meLoading, openSignIn } = useApp()
  if (address) return <Mine key={address} address={address} />
  return (
    <Container className="py-16">
      <div className="mx-auto max-w-xl text-center">
        <h1 className="display text-[30px] md:text-[38px]">Your portfolio</h1>
        {meLoading ? <div className="mx-auto mt-6 h-24 animate-pulse rounded-xl border border-border bg-card" role="status" aria-label="Loading your account" /> : (
          <>
            <p className="mt-2 text-text-2">Sign in to see your bets, balance and earnings. New accounts start with 1,000 tUSD.</p>
            <button type="button" onClick={openSignIn} className={`mt-6 ${buttonPrimary} px-6 py-3`}>Sign in</button>
          </>
        )}
      </div>
    </Container>
  )
}

function Mine({ address }: { address: string }) {
  const { markets, marketsError, balance, now: clock } = useApp()
  const { held, down, changed } = useHeld(address)
  const { rows, problem, at, now, seed, reload } = useRows(held)
  const { rows: positions, down: marketsDown } = usePositions(address, markets, useRecentTrades(markets))
  const [pick, setPick] = useState<BetPick | null>(null)
  const [all, setAll] = useState(false)

  const noBets = down && !rows, noMarkets = !positions && (marketsDown || (!markets && !!marketsError))
  const p = portfolioOf(rows ?? [], positions ?? [], now)
  // Half of an answer would show a total that is too low.
  const ready = !!rows && !!positions, open = p.running.length + p.markets.length, ended = [...p.over.map((b) => ({ bet: b })), ...p.lost.map((market) => ({ market }))]
  const big = ready && balance !== null ? tusdDown(balance + p.worth) : '–'

  return (
    <div className="page-in">
      <Container className="space-y-6 py-8 md:py-10">
        <PageTitle title="Portfolio" />

        <section aria-label="Account value" className="rounded-2xl border border-border bg-surface">
          <div className="grid grid-cols-3 gap-x-3 gap-y-5 p-5 max-[359px]:grid-cols-2 md:grid-cols-[1.3fr_1fr_1fr_1fr] md:items-end md:gap-5">
            <div className="col-span-full md:col-span-1">
              <p className="text-[13px] font-medium text-text-2">Total value</p>
              <p className="fig mt-1 text-[34px] font-bold leading-none tracking-[-0.02em] max-[359px]:text-[28px] md:text-[28px] lg:text-[36px]">{big} <span className="text-[16px] font-medium text-text-2">tUSD</span></p>
              {ready && p.change !== null && <p className={clsx('num mt-2 text-[14px] font-semibold', p.change >= 0n ? 'text-yes' : 'text-no')}>{signed(p.change)} tUSD on open bets</p>}
              {ready && p.uncounted > 0 && <p className="mt-1 text-[13px] text-text-2">Not counting {p.uncounted} {p.uncounted === 1 ? 'bet' : 'bets'} without a price right now.</p>}
            </div>
            <Figure name="Cash">{balance === null ? '–' : tusdDown(balance)}</Figure>
            <Figure name="In bets">{ready ? tusdDown(p.worth) : '–'}</Figure>
            <Figure name="Open bets">{ready ? open : '–'}</Figure>
          </div>
        </section>

        <StaleNote problem={problem} at={at} now={now} />

        <section aria-label="Open bets">
          <div className="mb-3 flex flex-col gap-x-4 gap-y-0.5 md:flex-row md:items-baseline md:justify-between">
            <h2 className="text-[20px] font-semibold tracking-[-0.01em]">Open bets</h2>
            <p className="text-[12.5px] text-text-2">A share of the right side pays 1 tUSD.</p>
          </div>
          <div className="space-y-2">
            {noBets && <Note>Your match bets can’t be read right now. We keep trying.</Note>}
            {noMarkets && <Note>Your bets on other markets can’t be read right now. We keep trying.</Note>}
            {p.running.length + p.markets.length > 0 && (
              <ul className="space-y-2">
                {p.running.map((b) => <BetCard key={`${b.row.held.id} ${b.line.yes}`} bet={b} onSell={() => setPick({ match: b.row.held.match!, pick: b.row.held.pick!, yes: b.line.yes, sell: true })} />)}
                {p.markets.map((m) => <MarketCard key={String(m.m.id)} row={m} now={clock} />)}
              </ul>
            )}
            {!noBets && !noMarkets && !ready && <div className="h-28 animate-pulse rounded-xl border border-border bg-card" role="status" aria-label="Loading your bets" />}
            {ready && !open && (
              <div className="rounded-xl border border-dashed border-border-hover p-6 text-[14px] text-text-2">
                No open bets. <Link className="font-semibold text-brand hover:underline" to="/sports">Call a match</Link> or <Link className="font-semibold text-brand hover:underline" to="/markets">browse markets</Link>.
              </div>
            )}
          </div>
        </section>

        {ended.length > 0 && (
          <section aria-label="Finished bets">
            <h2 className="mb-3 text-[20px] font-semibold tracking-[-0.01em]">Finished bets</h2>
            <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
              {ended.slice(0, all ? undefined : FIRST).map((e) => {
                const line = 'bet' in e ? e.bet.line : { title: displayQuestion(e.market.m), main: 'Lost', change: changeOf(e.market), sub: `Decided: ${outcomeOf(e.market.m)}.` }
                const to = 'bet' in e ? betLink(e.bet) : `/m/${e.market.m.id}`
                return <li key={to ?? line.title} className="px-5 py-3.5"><LineText line={line} title={to ? <Link to={to} className="hover:underline">{line.title}</Link> : undefined} /></li>
              })}
            </ul>
            {!all && ended.length > FIRST && <button type="button" onClick={() => setAll(true)} className="mt-2 h-10 cursor-pointer rounded-lg px-3 text-[14px] font-semibold text-brand hover:bg-elevated">Show all {ended.length}</button>}
          </section>
        )}

        <Earnings address={address} markets={markets} />
      </Container>
      {pick && <BetDialog pick={pick} seed={seed(pick.match)} owned={sharesOn(held, pick.match, pick.pick)} onClose={() => setPick(null)} onDone={() => { changed(); reload() }} />}
    </div>
  )
}

const betLink = ({ row: { held } }: HeldBet) => (held.match ? `/match/${held.match}?bet=${held.pick}` : null)

function Figure({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="min-w-0 md:border-l md:border-border md:pl-6">
      <p className="text-[12.5px] text-text-2">{name}</p>
      <p className="fig mt-1 break-words text-[16px] font-semibold min-[400px]:text-[18px] md:text-[20px]">{children}</p>
    </div>
  )
}
const Note = ({ children }: { children: ReactNode }) => <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-[14px] text-text-2">{children}</p>

const action = 'inline-flex h-9 shrink-0 cursor-pointer items-center rounded-lg px-4 text-[13px] font-semibold transition-colors'
const solid = `${action} bg-brand-strong text-white hover:bg-brand-hover`

/** One held side: what it is, its numbers, and what can be done with it. */
function Card({ icon, title, to, chips, cells, note, button }: {
  icon?: ReactNode; title: string; to: string | null; chips: { text: string; yes: boolean | null }[]; cells: [string, ReactNode][]; note?: string; button?: ReactNode
}) {
  return (
    <li className="rounded-xl border border-border bg-card p-5 transition-colors hover:border-border-hover max-[359px]:p-4">
      <div className="flex items-start gap-3">
        {icon}
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-[15px] font-semibold leading-snug">{to ? <Link to={to} className="hover:underline">{title}</Link> : title}</h3>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {chips.map((c) => <span key={c.text} className={clsx('num rounded-md px-2 py-0.5 text-[12.5px] font-semibold', c.yes === null ? 'bg-elevated text-text-2' : c.yes ? 'bg-yes-soft text-yes' : 'bg-no-soft text-no')}>{c.text}</span>)}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-border pt-3">
        <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 gap-y-2.5 text-[13px] sm:grid-cols-4">
          {cells.map(([name, value]) => <div key={name} className="min-w-0"><dt className="text-text-2">{name}</dt><dd className="num break-words text-[14px] font-semibold">{value}</dd></div>)}
        </dl>
        {button}
      </div>
      {note && <p className="num mt-2.5 text-[13px] text-text-2">{note}</p>}
    </li>
  )
}
const change = (v: bigint | null): ReactNode => (v === null ? '–' : <span className={v >= 0n ? 'text-yes' : 'text-no'}>{signed(v)}</span>)

function BetIcon({ match: m, pick }: { match: Match; pick: string }) {
  const player = isPlayerBet({ pick }) && m.bets.find((b) => b.pick === pick)?.player
  if (player) return <Shirt kit={kitOf(m.league, m[player.team])} name={player.name} size={40} />
  const teams = pick === 'home' || pick.startsWith('home-') ? [m.home] : pick === 'away' || pick.startsWith('away-') ? [m.away] : [m.home, m.away]
  return <span className="mt-0.5 flex shrink-0 gap-1">{teams.map((t) => <Crest key={t.id} src={t.logo} name={t.name} size={teams.length > 1 ? 22 : 32} />)}</span>
}

function BetCard({ bet: b, onSell }: { bet: HeldBet; onSell: () => void }) {
  const { row: { held, match, state }, line } = b, n = line.now
  const side = match && held.pick ? sideNames(match, { pick: held.pick })[line.yes ? 0 : 1] : line.yes ? 'Yes' : 'No'
  const icon = match && held.pick ? <BetIcon match={match} pick={held.pick} /> : undefined
  // Once the result is called, or while it is checked, there is no price: only what comes back.
  if (!n) {
    return <Card icon={icon} title={line.title} to={betLink(b)} chips={[{ text: line.main, yes: state === 'called' && held.status !== 'Void' ? !!b.row.worth : null }]} note={line.sub}
      cells={[['Paid', tusdDown(held.holding.cost_yes + held.holding.cost_no)], [held.status === 'Void' ? 'Comes back' : 'Payout', tusdDown(b.row.worth ?? 0n)]]} />
  }
  const why = line.sub.replace(/^(\S+ shares?\. )?Pays \S+ tUSD if right\.\s*/, '')
  return (
    <Card icon={icon} title={line.title.replace(/^No: /, '')} to={betLink(b)}
      chips={[{ text: `${side} · ${tusdDown(n.shares)} ${n.shares === 10_000_000n ? 'share' : 'shares'}${n.price === null ? '' : ` · now ${priceText(n.price)}`}`, yes: line.yes }, ...(state === 'waiting' ? [{ text: line.main, yes: null }] : [])]}
      cells={b.row.why === 'off' ? [['Paid', tusdDown(n.cost)], ['Comes back', tusdDown(n.cost)]] : [['Paid', tusdDown(n.cost)], ['Worth now', n.worth === null ? '–' : tusdDown(n.worth)], ['If right', tusdDown(n.shares)], ['Up or down', change(line.change)]]}
      note={why || undefined}
      button={line.sell && <button type="button" onClick={onSell} aria-label={`Sell ${line.title}`} className={solid}>Sell</button>} />
  )
}

function crestOf(m: Market) {
  if (!m.group) return ''
  const [, , home, away] = m.group.split('|'), k = outcomeKind(m)
  return k === 'home' ? crestFor(home) : k === 'away' ? crestFor(away) : ''
}

function MarketCard({ row: p, now }: { row: PositionRow; now: number }) {
  const { m } = p, result = outcomeOf(m), crest = crestOf(m), to = `/m/${m.id}`, yesNow = Math.round(priceYesBps(m) / 100)
  const sides = ([true, false] as const).filter((yes) => (yes ? p.yes : p.no) > 0n)
  const open = !result && m.status.tag === 'Open' && Number(m.close_time) * 1000 > now
  return (
    <Card icon={crest ? <span className="mt-0.5"><Crest src={crest} name={displayQuestion(m)} size={32} /></span> : undefined} title={displayQuestion(m)} to={to}
      chips={[...sides.map((yes) => ({ text: `${yes ? 'Yes' : 'No'} · ${tusdDown(yes ? p.yes : p.no)} shares${result ? '' : ` · now ${yes ? yesNow : 100 - yesNow}¢`}`, yes })),
        ...(result ? [{ text: result === 'Invalid' ? 'Called off' : `Decided: ${result}`, yes: null }] : open ? [] : [{ text: 'Awaiting result', yes: null }])]}
      cells={[['Paid', p.cost === null ? '–' : tusdDown(p.cost)], [result ? 'Payout' : 'Worth now', tusdDown(valueOf(p))], ...(result ? [] : [['If right', tusdDown(p.yes > p.no ? p.yes : p.no)] as [string, ReactNode]]), ['Up or down', change(changeOf(p))]]}
      note={p.cost === null ? 'What it cost is not known: Stellar only keeps trades for about a week.' : undefined}
      button={result ? <Link to={to} className={solid}>Redeem</Link> : open && <Link to={`${to}?sell=${biggerSide(p) ? 'yes' : 'no'}`} aria-label={`Sell ${displayQuestion(m)}`} className={solid}>Sell</Link>} />
  )
}

/** What the markets this person opened have earned them. */
function Earnings({ address, markets }: { address: string; markets: Market[] | null }) {
  const { run, busy } = useApp()
  const [stats, setStats] = useState<{ markets: number; earned: bigint; claimable: bigint } | null>(null)
  useEffect(() => {
    let alive = true
    callboard().creator_stats({ creator: address }).then((t) => { if (alive) setStats(t.result) }, () => {})
    return () => { alive = false }
  }, [address, markets])
  return (
    <section aria-label="Creator earnings" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface p-5">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold">Creator earnings</h2>
        <p className="mt-0.5 text-[13px] text-text-2">
          {stats && !stats.markets ? <>You get 1% of every trade on a market you open. <Link to="/create" className="font-semibold text-brand hover:underline">Open one</Link></>
            : <>1% of every trade on {stats ? <>the {stats.markets.toLocaleString('en-US')} {stats.markets === 1 ? 'market' : 'markets'}</> : 'markets'} you opened, recorded on Stellar.</>}
        </p>
      </div>
      <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-3 text-[13px] sm:w-auto">
        <div><p className="text-text-2">Earned</p><p className="num text-[16px] font-semibold">{stats ? tusd(stats.earned) : '–'}</p></div>
        <div><p className="text-text-2">Ready to claim</p><p className="num text-[16px] font-semibold">{stats ? tusd(stats.claimable) : '–'}</p></div>
        <button type="button" onClick={() => run('Claiming creator earnings', 'Creator earnings sent to your wallet.', 'claim_creator_fees', {})} disabled={!!busy || !stats || stats.claimable <= 0n} className={`${solid} ml-auto disabled:cursor-default disabled:opacity-40`}>Claim</button>
      </div>
    </section>
  )
}
