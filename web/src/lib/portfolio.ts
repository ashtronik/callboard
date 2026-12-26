// Everything somebody holds, from both contracts, as one list and one total.
import type { HeldRow } from './held'
import { linesOf, type HeldLine } from './heldWords'
import { outcomeOf } from './chain'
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
