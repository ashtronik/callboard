import { describe, expect, it } from 'vitest'
import type { Market } from '../chain'
import { eventPrices, groupEvents, isTwoWay, outcomeKind } from '../groups'

function market(id: number, question: string, group: string, poolYes: bigint, poolNo: bigint): Market {
  return {
    id: BigInt(id), question, group, image: '', creator: 'G', category: 'Sports', rules: '', source: '',
    created_at: 0n, close_time: 1_797_800_000n, kind: { tag: 'Event', values: undefined },
    status: { tag: 'Open', values: undefined }, resolution: { tag: 'Pending', values: undefined },
    proposal: { tag: 'Empty', values: undefined }, pool_yes: poolYes, pool_no: poolNo,
    collateral: 0n, volume: 10n, trades: 0, creator_fees: 0n, bond_held: 0n,
  } as Market
}

const g = 'EPL|2026-12-20|Arsenal|Man Utd'

describe('match grouping', () => {
  it('recognises home, draw and away markets', () => {
    expect(outcomeKind(market(1, 'Arsenal win vs Man Utd?', g, 1n, 1n))).toBe('home')
    expect(outcomeKind(market(2, 'Arsenal vs Man Utd ends in a draw?', g, 1n, 1n))).toBe('draw')
    expect(outcomeKind(market(3, 'Man Utd win at Arsenal?', g, 1n, 1n))).toBe('away')
  })
  it('groups three markets into one event with their prices', () => {
    const ev = groupEvents([
      market(1, 'Arsenal win vs Man Utd?', g, 100n, 100n),
      market(2, 'Arsenal vs Man Utd ends in a draw?', g, 300n, 100n),
      market(3, 'Man Utd win at Arsenal?', g, 100n, 300n),
      market(4, 'Not a match', '', 1n, 1n),
    ])
    expect(ev).toHaveLength(1)
    expect(ev[0]).toMatchObject({ league: 'EPL', home: 'Arsenal', away: 'Man Utd', volume: 30n, resolved: false })
    expect(eventPrices(ev[0])).toEqual({ home: 50, draw: 25, away: 75 })
    expect(isTwoWay(ev[0])).toBe(false)
  })
  it('treats NBA games as two-way', () => {
    const [ev] = groupEvents([market(5, 'Boston Celtics beat the Washington Wizards?', 'NBA|2026-12-17|Boston Celtics|Washington Wizards', 1n, 1n)])
    expect(isTwoWay(ev)).toBe(true)
  })
})
