import { describe, expect, it } from 'vitest'
import { mergeFresh, progress } from '../freshness'
import type { Market } from '../chain'

const mk = (id: number, trades: number, extra: Partial<Market> = {}) => ({
  id: BigInt(id), trades, pool_yes: 100n, pool_no: 100n, rules: '', source: '',
  status: { tag: 'Open', values: undefined }, resolution: { tag: 'Pending', values: undefined }, ...extra,
}) as unknown as Market

describe('market freshness', () => {
  it('ranks resolution over status over trade count', () => {
    expect(progress(mk(1, 5))).toBeGreaterThan(progress(mk(1, 4)))
    expect(progress(mk(1, 0, { status: { tag: 'Proposed', values: undefined } } as never))).toBeGreaterThan(progress(mk(1, 99)))
    expect(progress(mk(1, 0, { resolution: { tag: 'Yes', values: undefined } } as never))).toBeGreaterThan(progress(mk(1, 99, { status: { tag: 'Disputed', values: undefined } } as never)))
  })

  it('keeps a newer chain read over a stale cached list, then drops it once the list catches up', () => {
    const fresh = new Map([['1', mk(1, 3, { pool_yes: 80n } as never)]])
    const stale = mergeFresh([mk(1, 2), mk(2, 0)], fresh)
    expect(stale[0].trades).toBe(3)
    expect(stale[0].pool_yes).toBe(80n)
    expect(fresh.size).toBe(1)
    const caughtUp = mergeFresh([mk(1, 3), mk(2, 0)], fresh)
    expect(caughtUp[0].pool_yes).toBe(100n)
    expect(fresh.size).toBe(0)
  })
})
