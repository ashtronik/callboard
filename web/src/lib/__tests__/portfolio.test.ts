import { expect, it } from 'vitest'
import { rowOf, type Held } from '../held'
import { biggestOf, portfolioOf } from '../portfolio'
import { costAfter, positionOf, type PositionRow } from '../recent'
import type { TradeEvent } from '../chain'
import { markets, matches, NOW } from './real'

const U = 10_000_000n
const villa = matches.find((m) => m.home.short === 'Aston Villa' && m.away.short === 'Leeds')!
const none = { yes: 0n, no: 0n, cost_yes: 0n, cost_no: 0n, spent: 0n, received: 0n, paid: false }
const ten = { yes: 10n * U, cost_yes: 4n * U, spent: 4n * U }
let id = 0n
const row = (holding: Partial<Held['holding']>, over: Partial<Held> = {}, m: typeof villa | null | undefined = villa) =>
  rowOf({ id: ++id, question: 'Aston Villa to beat Leeds', match: villa.id, pick: 'home', status: 'open', calledAt: null, hold: 600n, holding: { ...none, ...holding }, ...over }, m, NOW, NOW)
const unread = (holding: Partial<Held['holding']>) => rowOf(row(holding).held, undefined, 0, NOW)
const market = markets.find((m) => m.id === 236n)!
const decided = (tag: 'Yes' | 'No' | 'Invalid') => ({ ...market, resolution: { tag: 'Final', values: [{ tag }] } }) as unknown as typeof market
const has = (over: Partial<PositionRow>): PositionRow => ({ m: market, yes: 0n, no: 0n, cost: 0n, ...over })
const trade = (buy: boolean, yes: boolean, amount: bigint, shares: bigint) => ({ buy, yes, amount, shares }) as TradeEvent

it('takes the cost of sold shares out with them, each side on its own', () => {
  expect(costAfter([trade(true, true, 40n, 100n), trade(true, false, 30n, 50n), trade(false, true, 35n, 50n)])).toEqual({ yes: 50n, no: 50n, cost: 50n })
  expect(costAfter([trade(false, true, 5n, 10n)])).toMatchObject({ yes: -10n, cost: 0n })
})
it('knows a cost only when the trades still kept explain every share', () => {
  const bought = trade(true, true, 40n, 100n)
  expect(positionOf(market, { yes: 100n, no: 0n }, [bought])).toMatchObject({ cost: 40n })
  expect(positionOf(market, { yes: 150n, no: 0n }, [bought])).toMatchObject({ yes: 150n, cost: null })
  expect(positionOf(market, { yes: 100n, no: 0n }, [])).toMatchObject({ cost: null })
})
it('adds up both kinds of bet, and counts what has no price', () => {
  const p = portfolioOf([row(ten), unread(ten), row({ ...ten, no: U, cost_no: U })], [has({ no: 10n * U, cost: 3n * U }), has({ yes: U, cost: null })], NOW)
  // 3.822 + 3.822 + 0.588 on matches; the markets at their own price.
  const markets = p.worth - 38_220_000n * 2n - 5_880_000n
  expect(markets).toBe(p.markets.reduce((s, m) => s + (m.no ? 5n * U : 5n * U / 10n), 0n))
  expect([p.running.length, p.uncounted, p.markets.length]).toEqual([4, 1, 2])
  expect(p.change).toBe((38_220_000n - 4n * U) * 2n + (5_880_000n - U) + 2n * U)
})
it('counts a called result by its payout, once, even with both sides held', () => {
  const p = portfolioOf([row({ ...ten, no: 3n * U, spent: 6n * U }, { status: 'No', calledAt: 1n })], [], NOW)
  expect(p).toMatchObject({ worth: 3n * U, change: -3n * U, uncounted: 0 })
  expect(p.running).toHaveLength(1)
})
it('puts what is over at the end, newest first, and never counts it', () => {
  const p = portfolioOf([row({ ...ten, received: 10n * U, paid: true }, { id: 1n, status: 'Yes' }), row({ spent: U }, { id: 9n })], [has({ m: decided('No'), yes: U, cost: U }), has({ m: decided('Yes'), yes: U, cost: U / 2n }), has({ m: decided('Invalid'), yes: U })], NOW)
  expect(p.over.map((b) => b.row.held.id)).toEqual([9n, 1n])
  expect(p.lost).toHaveLength(1)
  expect(p.markets).toHaveLength(2)
  expect(p.worth).toBe(U + U / 2n)
})
it('has no change to show without a bet', () => {
  expect(portfolioOf([], [], NOW)).toMatchObject({ worth: 0n, change: null, uncounted: 0 })
})
it('counts the money of a match that was called off', () => {
  expect(portfolioOf([row(ten, {}, { ...villa, state: 'post', finished: false })], [], NOW)).toMatchObject({ worth: 4n * U, change: 0n, uncounted: 0 })
})
it('picks the bet worth the most, from either contract', () => {
  const small = has({ yes: U, cost: U / 4n }), big = has({ no: 40n * U, cost: 25n * U })
  const pick = (rows: Parameters<typeof portfolioOf>[0], markets: PositionRow[]) => biggestOf(portfolioOf(rows, markets, NOW), NOW)
  expect(pick([row(ten)], [small])).toMatchObject({ to: `/match/${villa.id}?bet=home`, worth: 38_220_000n, side: 'Yes', can: { text: 'Sell' } })
  expect(pick([row(ten)], [small, big])).toMatchObject({ to: `/m/${market.id}`, worth: 20n * U, change: -5n * U, side: 'No' })
  expect(pick([unread(ten)], [])).toBeNull()
})
