// Everything somebody holds, from both contracts, as one list and one total.
import { sideNames } from './betCard'
import type { HeldRow } from './held'
import { linesOf, type HeldLine } from './heldWords'
import { outcomeOf, priceYesBps } from './chain'
import { displayQuestion } from './groups'
import { valueOf, type PositionRow } from './recent'

export interface HeldBet { row: HeldRow; line: HeldLine }
export interface Portfolio {
  /** Bets on matches: still running or not paid yet, then the finished ones, newest first. */
  running: HeldBet[]
  over: HeldBet[]
  /** Markets people opened: running or with something to take out, then the lost ones. */
  markets: PositionRow[]
  lost: PositionRow[]
  /** What it is all worth now, and how many bets have no price to count. */
  worth: bigint
  uncounted: number
  /** Up or down against the cost, over the bets where both are known. Null when there are none. */
  change: bigint | null
}

/** The bigger side of a market, for its sell form. */
export const biggerSide = (p: PositionRow) => p.yes >= p.no
/** What a market made or lost so far, or null when its cost is no longer known. */
export const changeOf = (p: PositionRow) => (p.cost === null ? null : valueOf(p) - p.cost)

const OVER = ['won', 'lost', 'refunded', 'sold']

export function portfolioOf(rows: HeldRow[], positions: PositionRow[], now: number, timeZone?: string): Portfolio {
  const bets = [...rows].sort((a, b) => Number(b.held.id - a.held.id)).flatMap((row) => linesOf(row, now, timeZone).map((line) => ({ row, line })))
  const running = bets.filter((b) => !OVER.includes(b.row.state)), over = bets.filter((b) => OVER.includes(b.row.state))
  const isLost = (p: PositionRow) => !!outcomeOf(p.m) && valueOf(p) === 0n
  const markets = positions.filter((p) => !isLost(p)), lost = positions.filter(isLost)

  let worth = markets.reduce((sum, p) => sum + valueOf(p), 0n), uncounted = 0
  const changes = markets.flatMap((p) => changeOf(p) ?? [])
  for (const { row, line } of running) {
    // A called bet is one line for both sides, and its payout is certain. So is the money of a match that was called off.
    const value = row.state === 'called' ? row.worth : row.why === 'off' && line.now ? line.now.cost : line.now?.worth ?? null
    if (value === null) { uncounted++; continue }
    worth += value
    changes.push(line.now ? value - line.now.cost : value + row.held.holding.received - row.held.holding.spent)
  }
  return { running, over, markets, lost, worth, uncounted, change: changes.length ? changes.reduce((a, b) => a + b, 0n) : null }
}

/** One bet, ready for a small card. */
export interface Biggest {
  title: string; to: string | null
  /** What is held: "Yes", "76ers". Null once a result is called. */
  side: string | null; yes: boolean
  shares: bigint | null
  /** What one share is worth, in hundredths of a cent. */
  price: bigint | null
  worth: bigint; change: bigint | null
  /** What can be done with it now, or why nothing can. */
  can: { text: 'Sell' | 'Redeem'; to: string } | null
  why: string
}

/** The bet worth the most. Null when nothing held has a value to compare. */
export function biggestOf(p: Portfolio, now: number): Biggest | null {
  const bets = p.running.flatMap(({ row, line }): Biggest[] => {
    const { held, match, state } = row, n = line.now
    const worth = n ? (row.why === 'off' ? n.cost : n.worth) : row.worth
    if (worth === null) return []
    const page = held.match && `/match/${held.match}?bet=${held.pick}`
    return [{
      title: line.title.replace(/^No: /, ''), to: page, yes: line.yes, worth, change: line.change,
      side: !n ? null : match && held.pick ? sideNames(match, { pick: held.pick })[line.yes ? 0 : 1] : line.yes ? 'Yes' : 'No',
      shares: n?.shares ?? null, price: n?.price ?? null,
      can: line.sell && page ? { text: 'Sell', to: `${page}&sell=${line.yes ? 'yes' : 'no'}` } : null,
      why: state === 'called' ? line.main : state === 'waiting' ? 'Awaiting result' : 'Can’t be sold right now',
    }]
  })
  const markets = p.markets.map((r): Biggest => {
    const { m } = r, yes = biggerSide(r), to = `/m/${m.id}`, done = !!outcomeOf(m), bps = BigInt(priceYesBps(m))
    const open = !done && m.status.tag === 'Open' && Number(m.close_time) * 1000 > now
    return {
      title: displayQuestion(m), to, yes, side: yes ? 'Yes' : 'No', shares: yes ? r.yes : r.no, price: done ? null : yes ? bps : 10_000n - bps,
      worth: valueOf(r), change: changeOf(r), can: done ? { text: 'Redeem', to } : open ? { text: 'Sell', to: `${to}?sell=${yes ? 'yes' : 'no'}` } : null, why: 'Awaiting result',
    }
  })
  return [...bets, ...markets].sort((a, b) => (a.worth === b.worth ? 0 : a.worth > b.worth ? -1 : 1))[0] ?? null
}
