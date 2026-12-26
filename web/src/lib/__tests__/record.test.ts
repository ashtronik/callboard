import { expect, it } from 'vitest'
import { against, profitOf, rank, readRecord, share, type TrackRecord } from '../record'

const none = { done: 0, right: 0 }
const person = (who: string, right: number, done: number, profit = 0n, held = { done: 0, won: 0, expected: 0 }): TrackRecord =>
  ({ who, right, done, spent: 100n, received: 100n + profit, by: { match: none, player: none }, held, last: [] })
const order = (list: TrackRecord[]) => list.map((p) => p.who)

it('ranks by how often people are right, not by how much they made', () => {
  const { ranked } = rank([person('rich', 5, 10, 900n), person('right', 8, 10, 1n), person('more', 16, 20), person('poor', 5, 10, -5n)])
  expect(order(ranked)).toEqual(['more', 'right', 'rich', 'poor'])
})
it('gives no rank before 10 finished bets, however good they are', () => {
  const { ranked, rest } = rank([person('lucky', 9, 9), person('ten', 1, 10), person('new', 1, 2), person('newer', 0, 2)])
  expect(order(ranked)).toEqual(['ten'])
  expect(order(rest)).toEqual(['lucky', 'new', 'newer'])
})
it('never divides by nothing', () => {
  expect(share(none)).toBe(0)
  expect(share({ done: 3, right: 2 })).toBe(67)
  expect(rank([])).toEqual({ ranked: [], rest: [] })
})
it('compares kept bets with their prices', () => {
  expect(against(person('a', 1, 1))).toBeNull()
  expect(against(person('a', 1, 1, 0n, { done: 2, won: 0, expected: 1.1 }))).toBeNull()
  expect(against(person('a', 1, 1, 0n, { done: 9, won: 6, expected: 5.2 }))).toBe('Of the 9 bets kept to the end, 6 won. The prices paid said about 5.')
})
it('reads an answer of the server', () => {
  const sent = { ...person('a', 0, 1), spent: '80000000', received: '0', last: [{ id: '3', question: 'q', about: 'match' as const, right: false, spent: '80000000', received: '0', held: { yes: true, price: 5714, won: false } }] }
  const r = readRecord(sent)
  expect(profitOf(r)).toBe(-80_000_000n)
  expect(r.last[0]).toMatchObject({ id: 3n, spent: 80_000_000n, held: { price: 5714 } })
})
