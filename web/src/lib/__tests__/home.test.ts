import { describe, expect, it } from 'vitest'
import type { Match } from '../bets'
import type { Market } from '../chain'
import { countsOf, examplesFrom, extrasOf, featuredOf, listOf, matchesNamed, trendingOf } from '../home'
import { bet, markets as real, matches, NOW } from './real'

const sec = NOW / 1000
let id = 0
const market = (over: Partial<Market> = {}): Market => ({ ...real[0], id: BigInt(++id), category: 'Crypto', created_at: BigInt(sec), close_time: BigInt(sec + 3600), volume: 0n, question: `Question ${id}`, ...over })
const price = (created: string): Partial<Market> => ({ kind: { tag: 'Price', values: [{ asset: 'XLM', strike: 1n, above: true }] } as Market['kind'], created_at: BigInt(Date.parse(created) / 1000) })
const closed = { close_time: BigInt(sec) }
const old = { group: 'EPL|2026-12-26|Aston Villa|Leeds', category: 'Sports' }
const list = (all: Market[], over = {}) => listOf(all, { cat: 'All', q: '', sort: 'trending', ...over }, NOW)

describe('markets', () => {
  it('puts the most traded first, one of each category before a second one', () => {
    const [a, b, c, d] = [market({ volume: 9n }), market({ volume: 8n }), market({ volume: 1n, category: 'AI' }), market({ volume: 2n })]
    expect(trendingOf([d, c, b, a], NOW, 3)).toEqual([a, c, b])
  })
  it('never puts forward closed ones, old matches or price markets from before the estimates', () => {
    const good = market(price('2026-12-17T00:00:00Z'))
    expect(trendingOf([market({ ...closed, volume: 9n }), market({ ...old, volume: 9n }), market({ ...price('2026-12-16T23:59:59Z'), volume: 9n }), good], NOW)).toEqual([good])
  })
  it('lists open markets, and counts the same ones', () => {
    const all = [market({ category: 'Tech' }), market(), market(closed), market(old), market(price('2026-12-01T00:00:00Z'))]
    expect(countsOf(all, NOW)).toEqual({ Technology: 1, Crypto: 2 })
    for (const [cat, n] of Object.entries(countsOf(all, NOW))) expect(list(all, { cat })).toHaveLength(n)
    expect(list(all)).toHaveLength(3)
  })
  it('finds closed ones and old matches by name, open ones first', () => {
    const over = market({ ...closed, question: 'Will the Villa win?' }), match = market({ ...old, question: 'Will Aston Villa beat Leeds?' })
    expect(list([over, market(), match], { q: ' VILLA ' })).toEqual([match, over])
  })
  it('sorts by what closes next and what is newest', () => {
    const a = market({ close_time: BigInt(sec + 50) }), b = market({ close_time: BigInt(sec + 20) })
    expect(list([a, b], { sort: 'closing' })).toEqual([b, a])
    expect(list([a, b], { sort: 'new' })).toEqual([b, a])
    expect(list([b, a], { sort: 'new' })).toEqual([b, a])
  })
})

const epl = matches.find((m) => m.league === 'EPL')!, nba = matches.find((m) => m.league === 'NBA')!
const make = (m: Match, name: string, inSec: number, over: Partial<Match> = {}): Match => ({ ...m, id: name, kickoff: sec + inSec, ...over })
const unpriced = (m: Match) => m.bets.map((b) => ({ ...b, price: null }))

describe('featuredOf', () => {
  const live = { state: 'in' as const }
  const football = make(epl, 'football', -600, live), basket = make(nba, 'basket', -300, live), next = make(epl, 'next', 600), later = make(nba, 'later', 900)
  it('prefers a game that can be bet on now', () => expect(featuredOf([later, next, football, basket], NOW)).toBe(basket))
  it('takes the next one over a game whose bets are closed', () => {
    expect(featuredOf([later, next, football], NOW)).toBe(next)
    expect(featuredOf([next, { ...basket, closing: true }], NOW)).toBe(next)
    expect(featuredOf([next, { ...basket, bets: unpriced(basket) }], NOW)).toBe(next)
  })
  it('skips one without prices while there is another', () => expect(featuredOf([{ ...next, bets: unpriced(next) }, later], NOW)).toBe(later))
  it('still shows a game when nothing can be bet on', () => {
    expect(featuredOf([football], NOW)).toBe(football)
    expect(featuredOf([{ ...next, bets: [] }], NOW)?.id).toBe('next')
    expect(featuredOf([make(epl, 'done', -9000, { state: 'post', finished: true })], NOW)).toBeNull()
  })
})

describe('extrasOf', () => {
  const at = (pick: string, group: string, buy: bigint, over = {}) => bet(pick, pick, { group, price: { yes: { buy, sell: buy - 100n }, no: { buy: 10_100n - buy, sell: 10_000n - buy } } as never, ...over })
  const GOALS = 'Goals', CORNERS = 'Corners'
  const m = make(epl, 'x', 600, { bets: [...epl.bets, at('goals-1.5', GOALS, 8000n), at('goals-2.5', GOALS, 5200n), at('corners-9.5', CORNERS, 4000n)] })
  it('takes the most even bet of each kind', () => expect(extrasOf(m, [])).toEqual(['goals-2.5', 'corners-9.5']))
  it('keeps what is shown while it runs', () => {
    expect(extrasOf(m, ['goals-1.5'])).toEqual(['goals-1.5', 'corners-9.5'])
    const over = { ...m, bets: m.bets.map((b) => (b.pick === 'goals-1.5' ? { ...b, status: 'Yes' as const } : b)) }
    expect(extrasOf(over, ['goals-1.5'])).toEqual(['goals-2.5', 'corners-9.5'])
  })
})

it('finds matches by team, playing first and finished last', () => {
  const team = epl.home.short.toLowerCase()
  const [a, b, c] = [make(epl, 'done', -9000, { state: 'post' }), make(epl, 'next', 600), make(epl, 'live', -60, { state: 'in' })]
  expect(matchesNamed([a, b, c, nba], ` ${team} `, NOW).map((m) => m.id)).toEqual(['live', 'next', 'done'])
  expect(matchesNamed([a], '  ', NOW)).toEqual([])
})

describe('examples to type', () => {
  it('names Arsenal and Saka while Arsenal has a match coming', () =>
    expect(examplesFrom(matches, NOW)).toEqual({ team: 'Arsenal', bets: ['10 on Arsenal to win', '5 on Saka to score', '15 on bitcoin'] }))
  it('names a team that really plays when Arsenal does not', () => {
    const others = matches.filter((m) => ![m.home.short, m.away.short].includes('Arsenal'))
    const { team, bets } = examplesFrom(others, NOW)
    expect(others.some((m) => [m.home.short, m.away.short].includes(team))).toBe(true)
    expect(bets).toEqual([`10 on ${team} to win`, '15 on bitcoin'])
  })
  it('still has something to show before the matches are loaded', () => expect(examplesFrom([], NOW).team).toBe('Arsenal'))
})
