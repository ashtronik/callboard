import { describe, expect, it } from 'vitest'
import { holdFor, readPick, STATS } from '../bets'
import { REFUND_AFTER } from '../liveOps'
import type { League } from '../../src/lib/bets'
import { paidAfter, rulesOf, sourceText } from '../../src/lib/rules'
import { allBets, bet, matches } from '../../src/lib/__tests__/real'

const LEAGUES: League[] = ['EPL', 'NBA']
const all = LEAGUES.flatMap((league) => [
  ...allBets(matches.find((m) => m.league === league)!).map((b) => [league, b.pick] as const),
  ...STATS[league].flatMap((s) => ['0.5', '1.5', '24.5'].map((l) => [league, `player-1-${s}-${l}`] as const)),
])

describe('the rules people read', () => {
  it('promise the waiting time the server uses, for every kind of bet', () => {
    expect(all.length).toBeGreaterThan(60)
    for (const [league, pick] of all) expect([pick, paidAfter(pick) * 60]).toEqual([pick, holdFor(readPick(pick, league)!)])
  })
  it('promise the refund after the time the server uses', () => {
    expect(REFUND_AFTER).toBe(48 * 3600)
  })
  it('say what counts, for every kind of bet', () => {
    const first = (pick: string, league: League = 'EPL') => rulesOf({ pick }, league)[0]
    expect(first('home')).toBe('The final score decides. Stoppage time counts.')
    expect(first('home', 'NBA')).toBe('The final score decides. Overtime counts.')
    expect(first('half-goals-0.5')).toBe('Only the first half counts, with its stoppage time.')
    expect(first('home-half')).toBe('Only the first half counts, with its stoppage time.')
    expect(first('away-corners-5.5')).toBe('Corners won in the whole match count. Stoppage time counts.')
    expect(first('player-1-goals-0.5')).toBe('Own goals don’t count as a goal for the player. Stoppage time counts.')
    expect(first('player-1-threes-2.5', 'NBA')).toBe('Three-pointers that go in count. Overtime counts.')
    for (const [league, pick] of all) for (const line of rulesOf({ pick }, league)) expect(line).toMatch(/^[A-Z].*\.$/)
  })
  it('promise a refund for a player who does not play, on player bets only', () => {
    expect(rulesOf({ pick: 'player-1-goals-0.5' }, 'EPL').join(' ')).toContain('If the player doesn’t play')
    expect(rulesOf({ pick: 'home' }, 'EPL').join(' ')).not.toContain('player')
  })
})
it('says where a price comes from, and nothing without a price', () => {
  expect(sourceText(bet('home', 'x'))).toContain('prediction markets')
  expect(sourceText(bet('player-1-goals-0.5', 'x', { books: 1 }))).toContain('one bookmaker’s price,')
  expect(sourceText(bet('player-1-goals-0.5', 'x', { books: 9 }))).toContain('9 bookmakers’ prices,')
  expect(sourceText(bet('player-1-goals-1.5', 'x', { books: 0 }))).toContain('to score once')
  expect(sourceText(bet('home', 'x', { price: null }))).toBeNull()
})
