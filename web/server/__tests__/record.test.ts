import { describe, expect, it, vi } from 'vitest'
import type { Holding, LiveBet } from '../../src/contracts/live'

const chain = vi.hoisted(() => ({ bets: [] as unknown[], people: {} as Record<string, string[]>, held: {} as Record<string, unknown> }))
vi.mock('../list', () => ({ readBets: async () => chain.bets }))
vi.mock('../chain', () => ({
  liveReader: () => ({ holders: async ({ id, start, limit }: { id: bigint; start: number; limit: number }) => ({ result: chain.people[String(id)].slice(start, start + limit) }) }),
  readHoldings: async (list: { id: bigint; who: string }[]) => list.map(({ id, who }) => chain.held[`${id}:${who}`]),
}))
const { finished, readRecords, recordOf } = await import('../record')

const U = 10_000_000n
const bet = (id: number, outcome: 'Yes' | 'No' | 'Void' | null, pick = 'home', holders = 1) => ({
  id: BigInt(id), question: `Bet ${id}`, holders,
  key: `EPL:401878737:${pick}:${pick.startsWith('player') ? 'bookmakers' : 'epl-ast-lee-2026-12-26'}`,
  status: outcome ? { tag: 'Called', values: [{ tag: outcome }, 1n] } : { tag: 'Open' },
}) as unknown as LiveBet
const holding = (h: Partial<Holding>): Holding => ({ yes: 0n, no: 0n, cost_yes: 0n, cost_no: 0n, spent: 10n * U, received: 0n, paid: false, ...h })
const yes = (h: Partial<Holding> = {}) => holding({ yes: 20n * U, cost_yes: 10n * U, paid: true, received: 20n * U, ...h })

describe('one finished bet', () => {
  it('is right when it made money', () => {
    expect(finished(bet(1, 'Yes'), yes())).toEqual({
      id: 1n, question: 'Bet 1', about: 'match', right: true, spent: 10n * U, received: 20n * U, held: { yes: true, price: 5_000, won: true },
    })
    expect(finished(bet(1, 'No'), yes({ received: 0n }))).toMatchObject({ right: false, held: { yes: true, won: false } })
    expect(finished(bet(1, 'No'), holding({ no: 40n * U, cost_no: 10n * U, paid: true, received: 40n * U }))).toMatchObject({ right: true, held: { yes: false, price: 2_500, won: true } })
  })
  it('counts a bet sold early by what came back, so a loss cannot be sold away', () => {
    expect(finished(bet(1, null), holding({ received: 1n * U }))).toMatchObject({ right: false, held: null })
    expect(finished(bet(1, null), holding({ received: 12n * U }))).toMatchObject({ right: true, held: null })
    expect(finished(bet(1, null), holding({ received: 10n * U }))).toMatchObject({ right: false })
  })
  it('leaves out bets still running, called off, or never made', () => {
    expect(finished(bet(1, null), yes({ paid: false }))).toBeNull()
    expect(finished(bet(1, 'Yes'), yes({ paid: false }))).toBeNull() // called, not paid yet
    expect(finished(bet(1, 'Void'), yes({ received: 10n * U }))).toBeNull()
    expect(finished(bet(1, 'Yes'), holding({ spent: 0n }))).toBeNull()
  })
  it('has no price to compare when both sides were held', () => {
    expect(finished(bet(1, 'Yes'), yes({ no: 5n * U, cost_no: 2n * U, spent: 12n * U }))).toMatchObject({ right: true, held: null })
  })
  it('knows a bet on a player from a bet on a match', () => {
    expect(finished(bet(1, 'Yes', 'player-308524-goals-0.5'), yes())?.about).toBe('player')
  })
})

it('adds up one person, and what the prices said would happen', () => {
  const list = [
    finished(bet(4, null), holding({ received: 2n * U }))!,
    finished(bet(3, 'Yes', 'player-308524-goals-0.5'), yes({ yes: 40n * U, received: 40n * U }))!,
    finished(bet(2, 'No'), yes({ received: 0n }))!,
    finished(bet(1, 'Yes'), yes())!,
  ]
  expect(recordOf('ann', list)).toEqual({
    who: 'ann', done: 4, right: 2, spent: 40n * U, received: 62n * U,
    by: { match: { done: 3, right: 1 }, player: { done: 1, right: 1 } },
    held: { done: 3, won: 2, expected: 1.25 }, last: list,
  })
  expect(recordOf('ann', Array.from({ length: 9 }, () => list[0])).last).toHaveLength(5)
})

it('reads everyone from Stellar, past the first page of buyers, newest bet first', async () => {
  const crowd = Array.from({ length: 60 }, (_, i) => `p${i}`)
  chain.bets = [bet(1, 'Yes', 'home', 60), bet(2, 'No', 'away', 2), bet(3, null, 'draw', 0)]
  chain.people = { 1: crowd, 2: ['p59', 'new'] }
  chain.held = { ...Object.fromEntries(crowd.map((who) => [`1:${who}`, yes()])), '2:p59': yes({ received: 0n }), '2:new': yes({ paid: false }) }
  const { people: all, bet: total } = await readRecords()
  expect(all).toHaveLength(60)
  expect(all.find((r) => r.who === 'new')).toBeUndefined()
  expect(all.find((r) => r.who === 'p59')).toMatchObject({ done: 2, right: 1, last: [{ id: 2n }, { id: 1n }] })
  // 62 bets of 10 tUSD each, the one still waiting for its money included.
  expect(total).toBe(620n * U)
})
