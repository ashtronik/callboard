// How often people are right, worked out from what the live contract keeps for
// every bet: what was spent, what came back and how it ended. The contract
// never removes a bet, so losses can't be hidden and anyone can check this.
import type { Holding, LiveBet } from '../src/contracts/live.js'
import { liveReader, readHoldings } from './chain.js'
import { readBets } from './list.js'
import { refOf } from './live.js'
import { inGroups, remember } from './remember.js'

const PAGE = 50
const AT_ONCE = 8
const LAST = 5

/** A finished bet: paid, or sold before the end. */
export interface Finished {
  id: bigint
  question: string
  about: 'match' | 'player'
  /** Made money. Selling a losing bet early still counts as a loss. */
  right: boolean
  /** The side held at the end and what one share cost, in hundredths of a cent. */
  held: { yes: boolean; price: number; won: boolean } | null
  spent: bigint
  received: bigint
}

export interface TrackRecord {
  who: string
  done: number
  right: number
  spent: bigint
  received: bigint
  by: Record<Finished['about'], { done: number; right: number }>
  /** Bets kept to the end, and how many should win if the prices were fair. */
  held: { done: number; won: number; expected: number }
  /** Newest first. */
  last: Finished[]
}

/** One person on one bet, or null while it still runs or if it was called off. */
export function finished(b: LiveBet, h: Holding): Finished | null {
  const out = !h.yes && !h.no
  if (!h.spent || !(h.paid || out)) return null
  const outcome = b.status.tag === 'Called' ? b.status.values[0].tag : null
  if (h.paid && outcome === 'Void') return null
  const yes = h.yes > 0n
  // Someone who held both sides backed neither, so there is no price to compare.
  const one = !out && !(h.yes && h.no)
  return {
    id: b.id, question: b.question, about: refOf(b.key)?.bet.kind === 'player' ? 'player' : 'match',
    right: h.received > h.spent, spent: h.spent, received: h.received,
    held: one ? { yes, price: Number(((yes ? h.cost_yes : h.cost_no) * 10_000n) / (yes ? h.yes : h.no)), won: outcome === (yes ? 'Yes' : 'No') } : null,
  }
}

/** Adds up one person's finished bets, given newest first. */
export function recordOf(who: string, list: Finished[]): TrackRecord {
  const r: TrackRecord = {
    who, done: 0, right: 0, spent: 0n, received: 0n,
    by: { match: { done: 0, right: 0 }, player: { done: 0, right: 0 } },
    held: { done: 0, won: 0, expected: 0 }, last: list.slice(0, LAST),
  }
  for (const f of list) {
    r.done += 1
    r.right += Number(f.right)
    r.spent += f.spent
    r.received += f.received
    r.by[f.about].done += 1
    r.by[f.about].right += Number(f.right)
    if (f.held) {
      r.held.done += 1
      r.held.won += Number(f.held.won)
      r.held.expected += Math.min(f.held.price, 10_000) / 10_000
    }
  }
  return r
}

/** Everyone who ever bought this bet. The list only grows, so a full one is kept. */
const holdersOf = (b: LiveBet) => remember(`holders:${b.id}:${b.holders}`, 3_600_000, async () => {
  const starts = Array.from({ length: Math.ceil(b.holders / PAGE) }, (_, i) => i * PAGE)
  const pages = await Promise.all(starts.map((start) => liveReader().holders({ id: b.id, start, limit: PAGE })))
  return pages.flatMap((p) => p.result)
})

export interface Records {
  /** Everyone with a finished bet. */
  people: TrackRecord[]
  /** All the money ever put on bets, running ones included. */
  bet: bigint
}

export const readRecords = () => remember('records', 20_000, async (): Promise<Records> => {
  const bets = (await readBets()).filter((b) => b.holders).reverse()
  const pairs = (await inGroups(bets, AT_ONCE, async (b) => (await holdersOf(b)).map((who) => ({ b, who })))).flat()
  const holdings = await readHoldings(pairs.map(({ b, who }) => ({ id: b.id, who })))
  const people = new Map<string, Finished[]>()
  pairs.forEach(({ b, who }, i) => {
    const f = holdings[i] && finished(b, holdings[i])
    if (f) people.set(who, [...(people.get(who) ?? []), f])
  })
  return {
    people: [...people].map(([who, list]) => recordOf(who, list)),
    bet: holdings.reduce((sum, h) => sum + (h?.spent ?? 0n), 0n),
  }
})
