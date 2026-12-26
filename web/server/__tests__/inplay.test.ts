// Bets during play: somebody at the ground can see a goal before a price moves,
// so these tests are about what is refused and in which order things are read.
import { Keypair } from '@stellar/stellar-sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPick, type Bet } from '../bets'
import type { League, Match } from '../match'
import { OPEN_IN_PLAY } from '../../src/lib/liveRules'

const source = vi.hoisted(() => ({ fetchMatch: vi.fn(), fetchPrice: vi.fn(), fetchPriceAfter: vi.fn(), fetchPlayerOffer: vi.fn(), bet: vi.fn() }))
vi.mock('../match', async (original) => ({ ...(await original<typeof import('../match')>()), fetchMatch: source.fetchMatch }))
vi.mock('../price', async (original) => ({ ...(await original<typeof import('../price')>()), fetchPrice: source.fetchPrice, fetchPriceAfter: source.fetchPriceAfter }))
vi.mock('../bookmakers', () => ({ fetchPlayerOffer: source.fetchPlayerOffer }))
vi.mock('../chain', async (original) => ({ ...(await original<typeof import('../chain')>()), liveReader: () => ({ bet: source.bet }) }))
vi.mock('../env', async (original) => ({ ...(await original<typeof import('../env')>()), env: { livePriceSecret: Keypair.random().secret() } }))
const { changed, LIVE_WAIT, look, quoteFor } = await import('../live')
const { isClosing, readMatch } = await import('../match')

const START = Date.parse('2026-12-26T13:00:00Z')
const team = (id: string, name: string, score: number) => ({ id, name, short: name, letters: '', logo: '', color: '', score })
const playing = (over: Partial<Match> = {}, home = 1, away = 0): Match => ({
  league: 'EPL', eventId: '401878737', kickoff: START / 1000 - 1_800, state: 'in', finished: false, closing: false, detail: "30'",
  home: team('362', 'Aston Villa', home), away: team('357', 'Leeds United', away), reds: 0, corners: 4, ...over,
})
const bet = (pick: string, league: League = 'EPL') => readPick(pick, league) as Bet
const ref = (pick = 'goals-2.5') => ({ league: 'EPL' as const, eventId: '401878737', bet: bet(pick), slug: 'epl-ast-lee-2026-12-26-total-2pt5' })
const price = { yes: { buy: 5200n, sell: 5000n }, no: { buy: 5000n, sell: 4800n }, at: START }

/** Runs it with a clock that can be wound forward, and gives the result or the refusal. */
async function run<T>(work: () => Promise<T>) {
  const settled = work().then((value) => ({ value, code: 'ok' }), (e) => ({ value: null, code: e.code ?? String(e) }))
  await vi.runAllTimersAsync()
  return settled
}

// The code for football during play is kept working for the day it is switched on.
beforeEach(() => {
  OPEN_IN_PLAY.EPL = true
  vi.resetAllMocks()
  vi.useFakeTimers({ now: START })
  source.fetchMatch.mockResolvedValue(playing())
  source.fetchPriceAfter.mockResolvedValue(price)
  source.fetchPrice.mockResolvedValue(price)
})
afterEach(() => { vi.useRealTimers() })

describe('looking at a match during play', () => {
  it('waits after the press, then takes a price newer than the wait, then checks the score', async () => {
    const order: string[] = []
    source.fetchMatch.mockImplementation(async () => { order.push(`score ${Date.now() - START}`); return playing() })
    source.fetchPriceAfter.mockImplementation(async (_slug, _yes, after: number) => { order.push(`price after ${after - START}`); return price })
    expect((await run(() => look(ref(), true))).code).toBe('ok')
    expect(order).toEqual(['score 0', `price after ${LIVE_WAIT}`, `score ${LIVE_WAIT}`])
    expect(source.fetchPrice).not.toHaveBeenCalled()
  })
  it('counts as during play from kick-off, even while the score source says it has not started', async () => {
    source.fetchMatch.mockResolvedValue(playing({ state: 'pre', kickoff: START / 1000 }, 0))
    await run(() => look(ref(), true))
    expect(source.fetchPriceAfter).toHaveBeenCalled()
  })
  it('does not wait before kick-off', async () => {
    source.fetchMatch.mockResolvedValue(playing({ state: 'pre', kickoff: START / 1000 + 1 }, 0))
    expect((await run(() => look(ref(), false))).code).toBe('ok')
    expect(source.fetchPriceAfter).not.toHaveBeenCalled()
    expect(Date.now()).toBe(START)
  })
  it.each([
    ['a goal at home', playing({}, 2)], ['a goal away', playing({}, 1, 1)], ['a cancelled goal', playing({}, 0)],
    ['a red card', playing({ reds: 1 })], ['the final whistle', playing({ state: 'post', finished: true })],
  ])('refuses when there was %s while it waited', async (_n, later) => {
    source.fetchMatch.mockResolvedValueOnce(playing()).mockResolvedValue(later)
    expect((await run(() => look(ref(), true))).code).toBe('match_changed')
  })
  it('refuses when the second score cannot be read', async () => {
    source.fetchMatch.mockResolvedValueOnce(playing()).mockRejectedValue(Object.assign(new Error('down'), { code: 'no_score' }))
    expect((await run(() => look(ref(), true))).code).toBe('no_score')
  })
  it('refuses when there is no new price', async () => {
    source.fetchPriceAfter.mockRejectedValue(Object.assign(new Error('old'), { code: 'no_price' }))
    expect((await run(() => look(ref(), true))).code).toBe('no_price')
  })
  it('never gives a price to an outside wallet, which could hold on to it', async () => {
    expect((await run(() => look(ref(), false))).code).toBe('account_only')
    expect(source.fetchPriceAfter).not.toHaveBeenCalled()
  })
  it('closes near the end of a basketball game, without waiting', async () => {
    source.fetchMatch.mockResolvedValue(playing({ closing: true }))
    expect((await run(() => look(ref(), true))).code).toBe('closing')
    expect(source.fetchPriceAfter).not.toHaveBeenCalled()
    expect(Date.now()).toBe(START)
  })
  it('closes when the last minutes begin while it waited', async () => {
    source.fetchMatch.mockResolvedValueOnce(playing()).mockResolvedValue(playing({ closing: true }))
    expect((await run(() => look(ref(), true))).code).toBe('closing')
  })
  it('has no bets on players', async () => {
    expect((await run(() => look({ ...ref('player-308524-goals-0.5'), slug: 'bookmakers' }, true))).code).toBe('started')
    expect(source.fetchPlayerOffer).not.toHaveBeenCalled()
  })
  it('signs the new price for a short time only, counted from after the wait', async () => {
    source.bet.mockResolvedValue({ result: { id: 7n, key: 'EPL:401878737:goals-2.5:epl-ast-lee-2026-12-26-total-2pt5', status: { tag: 'Open' }, round: 2 } })
    const t = { bet: 7n, buy: true, yes: true, qty: 1n, seen: 4940n, request: 'r', before: Infinity }
    const { value } = await run(() => quoteFor(Keypair.random().publicKey(), t, true))
    expect(value?.quote).toMatchObject({ price: 5200n, round: 2, until: BigInt((START + LIVE_WAIT) / 1000 + 20) })
    expect((await run(() => quoteFor(Keypair.random().publicKey(), { ...t, seen: 4939n }, true))).code).toBe('price_moved')
  })
  it('signs nothing after the moment the page stops waiting', async () => {
    source.bet.mockResolvedValue({ result: { id: 7n, key: 'EPL:401878737:goals-2.5:epl-ast-lee-2026-12-26-total-2pt5', status: { tag: 'Open' }, round: 2 } })
    const t = { bet: 7n, buy: true, yes: true, qty: 1n, seen: 5200n, request: 'r' }
    const at = async (before: number) => { vi.setSystemTime(START); return (await run(() => quoteFor(Keypair.random().publicKey(), { ...t, before }, true))).code }
    expect(await at(START + LIVE_WAIT)).toBe('ok')
    expect(await at(START + LIVE_WAIT - 1)).toBe('slow')
  })
})

describe('just before kick-off', () => {
  const soon = (seconds: number) => playing({ state: 'pre', kickoff: START / 1000 + seconds }, 0, 0)
  const t = { bet: 7n, buy: true, yes: true, qty: 1n, seen: 5200n, request: 'r', before: Infinity }
  beforeEach(() => {
    source.fetchPrice.mockResolvedValue(price)
    source.bet.mockResolvedValue({ result: { id: 7n, key: 'EPL:401878737:goals-2.5:epl-ast-lee-2026-12-26-total-2pt5', status: { tag: 'Open' }, round: 2 } })
  })
  it.each([[true, 20], [false, 45]])('signs no price that is still good after kick-off (own wallet: %s)', async (own, life) => {
    const until = async (seconds: number) => {
      source.fetchMatch.mockResolvedValue(soon(seconds))
      return Number((await run(() => quoteFor(Keypair.random().publicKey(), t, own))).value?.quote.until) - START / 1000
    }
    expect(await until(3_600)).toBe(life)
    expect(await until(10)).toBe(9)
  })
  it('signs nothing when the match starts while the price is read', async () => {
    source.fetchMatch.mockResolvedValue(soon(5))
    source.fetchPrice.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 6_000)); return price })
    expect((await run(() => quoteFor(Keypair.random().publicKey(), t, true))).code).toBe('match_changed')
    vi.setSystemTime(START)
    OPEN_IN_PLAY.EPL = false
    expect((await run(() => quoteFor(Keypair.random().publicKey(), t, true))).code).toBe('started')
  })
})

describe('a league that is not bet on during play', () => {
  beforeEach(() => { OPEN_IN_PLAY.EPL = false })
  it.each([['in play', playing()], ['past kick-off, before the score source says so', playing({ state: 'pre', kickoff: START / 1000 }, 0)]])('closes when a match is %s, and no price is even read', async (_n, match) => {
    source.fetchMatch.mockResolvedValue(match)
    for (const pick of ['home', 'draw', 'goals-2.5']) expect((await run(() => look(ref(pick), true))).code).toBe('started')
    expect(source.fetchPrice).not.toHaveBeenCalled()
    expect(source.fetchPriceAfter).not.toHaveBeenCalled()
  })
  it('is open until the second before kick-off', async () => {
    source.fetchMatch.mockResolvedValue(playing({ state: 'pre', kickoff: START / 1000 + 1 }, 0))
    expect((await run(() => look(ref(), true))).code).toBe('ok')
  })
  it('leaves basketball open', async () => {
    source.fetchMatch.mockResolvedValue(playing({ league: 'NBA' }))
    expect((await run(() => look({ ...ref(), league: 'NBA', bet: bet('home', 'NBA') }, true))).code).toBe('ok')
  })
})

describe('the last minutes of a basketball game', () => {
  const at = (period?: number, clock?: number, name = 'STATUS_IN_PROGRESS', state = 'in') => ({ period, clock, type: { state, name } })
  it.each([
    ['the start', at(1, 720), false], ['the end of the third quarter', at(3, 0, 'STATUS_END_PERIOD'), false], ['half-time', at(2, 0, 'STATUS_HALFTIME'), false],
    ['the start of the last quarter', at(4, 720), false], ['5:01 left', at(4, 301), false], ['5:00 left', at(4, 300), true], ['the last second', at(4, 0.4), true],
    ['the buzzer, with the clock back at 12:00', at(4, 720, 'STATUS_END_PERIOD'), true], ['overtime', at(5, 300), true], ['the start of a second overtime', at(6, 720), true],
    ['no quarter', at(undefined, 700), true], ['quarter 0', at(0, 0), true], ['no clock', at(4), true],
    ['before the game', at(0, 0, 'STATUS_SCHEDULED', 'pre'), false],
  ])('%s', (_n, status, closing) => { expect(isClosing('NBA', status)).toBe(closing) })
  it('says nothing about football, or an answer without a status', () => {
    expect(isClosing('EPL', at(2, 5_400))).toBe(false)
    expect(isClosing('EPL', at(5, 200))).toBe(false)
    expect(isClosing('NBA', undefined)).toBe(false)
  })
  it('is read from the score source with the match', () => {
    const side = (homeAway: string) => ({ homeAway, score: '99', team: { displayName: homeAway } })
    const event = { id: '1', date: '2026-12-25T22:00Z', status: at(4, 299), competitions: [{ competitors: [side('home'), side('away')] }] }
    expect(readMatch('NBA', event)).toMatchObject({ closing: true })
    expect(readMatch('NBA', { ...event, status: at(4, 400) })).toMatchObject({ closing: false })
  })
})

describe('what counts as a change', () => {
  it('counts a corner only for bets on corners', () => {
    expect(changed(bet('corners-9.5'), playing(), playing({ corners: 5 }))).toBe(true)
    expect(changed(bet('goals-2.5'), playing(), playing({ corners: 5 }))).toBe(false)
  })
  it('lets a basketball score move, but not the end of the game', () => {
    const nba = { league: 'NBA' as const }
    expect(changed(bet('home', 'NBA'), playing(nba, 51, 48), playing(nba, 54, 48))).toBe(false)
    expect(changed(bet('home', 'NBA'), playing(nba, 51, 48), playing({ ...nba, state: 'post' }, 51, 48))).toBe(true)
  })
  it('does not count kick-off itself', () => {
    expect(changed(bet('home'), playing({ state: 'pre' }, 0), playing({}, 0))).toBe(false)
  })
})

it('reads red cards and corners from the score source', () => {
  const side = (homeAway: string, name: string, corners: string) => ({ homeAway, score: '1', team: { displayName: name }, statistics: [{ name: 'foulsCommitted', displayValue: '9' }, { name: 'wonCorners', displayValue: corners }] })
  const event = {
    id: '1', date: '2026-12-26T12:30Z', status: { type: { state: 'in', completed: false } },
    competitions: [{ competitors: [side('home', 'Aston Villa', '3'), side('away', 'Leeds United', '2')], details: [{ redCard: false }, { redCard: true }, {}] }],
  }
  expect(readMatch('EPL', event)).toMatchObject({ reds: 1, corners: 5 })
  expect(readMatch('EPL', { ...event, competitions: [{ competitors: event.competitions[0].competitors.map(({ statistics: _s, ...c }) => c) }] })).toMatchObject({ reds: 0, corners: 0 })
})
