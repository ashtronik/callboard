import { expect, it } from 'vitest'
import { sharesFor, moneyFor } from '../bets'
import { worstPrice, OPEN_IN_PLAY } from '../liveRules'

const TEN = 100_000_000n

it('moves at most 1¢ before kick-off and 3¢ during play', () => {
  expect(worstPrice(true, 5_000n, false)).toBe(5_100n)
  expect(worstPrice(false, 5_000n, false)).toBe(4_900n)
  expect(worstPrice(true, 8_000n, true)).toBe(8_300n)
  expect(worstPrice(false, 8_000n, true)).toBe(7_700n)
})

it('never gives back over 5% less than the button said, at any price', () => {
  for (const live of [false, true]) for (let seen = 1n; seen <= 9_900n; seen++) {
    const dearer = worstPrice(true, seen, live), cheaper = worstPrice(false, seen, live)
    expect(dearer).toBeGreaterThanOrEqual(seen)
    expect(cheaper).toBeLessThanOrEqual(seen)
    // Two hundred-millionths of slack for the contract's rounding.
    expect(sharesFor(TEN, dearer) * 20n + 40n).toBeGreaterThanOrEqual(sharesFor(TEN, seen) * 19n)
    expect(moneyFor(TEN, cheaper) * 20n + 40n).toBeGreaterThanOrEqual(moneyFor(TEN, seen) * 19n)
  }
})

it('is as generous as that allows: one step further would be over 5% or over the cents', () => {
  for (let seen = 100n; seen <= 9_900n; seen += 7n) {
    const next = worstPrice(true, seen, true) + 1n, below = worstPrice(false, seen, true) - 1n
    expect(next - seen > 300n || (next - seen) * 20n > next).toBe(true)
    expect(seen - below > 300n || (seen - below) * 20n > seen).toBe(true)
  }
})

it('keeps football off during play until a real goal has been measured', () => {
  expect(Object.entries(OPEN_IN_PLAY).filter(([, open]) => open)).toEqual([['NBA', true]])
})
